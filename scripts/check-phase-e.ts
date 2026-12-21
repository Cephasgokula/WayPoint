// Java integration uses a disposable database so Flyway can manage its own schema.
import { startJava, supportAccess, verifyJava } from "./java-test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { importDemo, migrate, generate, staff } from "./store";
import { products } from "../lib/catalog";
import { scenarios } from "../lib/scenarios";
import { openDB } from "../lib/db";
import { seedTravel } from "../lib/travel";
import { local } from "../lib/mail";
import { pool } from "../lib/postgres";
import { GET as login, POST as auth } from "../app/api/auth/[...all]/route";
import { GET as data, POST as travel } from "../app/api/travel/route";
import { GET as stream, POST as lab } from "../app/api/lab/route";

const java = process.argv.includes("--java");
const origin = process.env.BETTER_AUTH_URL!;
const password = "sample-" + randomUUID();
const alice = "test@example.test";
const create = (scenario = "fast") => ({ action: "new", scenario });

function browser() {
  const cookies = new Map<string, string>();
  return async (path: string, body?: object, from = origin) => {
    const url = new URL(path, origin);
    const req = new Request(url, {
      method: body ? "POST" : "GET", body: JSON.stringify(body),
      headers: { origin: from, "content-type": "application/json", cookie: [...cookies].map(pair => pair.join("=")).join("; ") },
    });
    const route = url.pathname === "/api/travel" ? (body ? travel : data) :
      url.pathname === "/api/lab" ? (body ? lab : stream) : body ? auth : login;
    const res = await route(req);
    for (const cookie of res.headers.getSetCookie()) {
      const [key, value] = cookie.split(";")[0].split("=");
      if (value) cookies.set(key, value);
      else cookies.delete(key);
    }
    return res;
  };
}
async function mail(email: string) {
  const lines = (await readFile("data/mail.jsonl","utf8")).trim().split("\n");
  return lines.map(line => JSON.parse(line)).findLast(m => m.to === email).url as string;
}
async function register(email: string) {
  const client = browser();
  const credentials = { email, password };
  const registration = await client("/api/auth/sign-up/email", { ...credentials, name: "Example", role: "admin" });
  assert.equal(registration.status, 200);
  assert.equal((await client("/api/auth/sign-in/email", credentials)).status, 403);
  if (email === alice) {
    const path = "/api/auth/send-verification-email";
    const resend = { email, callbackURL: "/login?verified=1" };
    assert.ok((await client(path, resend)).ok);
    assert.equal(new URL(await mail(email)).searchParams.get("callbackURL"), resend.callbackURL);
    const original = globalThis.fetch;
    try {
      process.env.MAIL_ENDPOINT = "https://relay.example.test";
      process.env.MAIL_TOKEN = "fake";
      globalThis.fetch = async () => new Response(null, { status: 503 });
      assert.equal((await client(path, resend)).status, 503);
    } finally {
      globalThis.fetch = original;
      delete process.env.MAIL_ENDPOINT;
      delete process.env.MAIL_TOKEN;
    }
  }
  const link = await mail(email);
  assert.ok([200,302].includes((await client(link)).status));
  const res = await client("/api/auth/sign-in/email", credentials);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("set-cookie")!, /HttpOnly/i);
  assert.match(res.headers.get("set-cookie")!, /SameSite=Lax/i);
  return client;
}

async function migration() {
  const dir = await mkdtemp(join(tmpdir(), "waypoint-"));
  const file = join(dir,"demo.sqlite");
  const source = openDB(file);
  seedTravel(source);
  const id = randomUUID();
  source.prepare("INSERT INTO chats(id,customer,scenario) VALUES(?,'C1001','charge')").run(id);
  const { send } = await import("../lib/agent");
  await send(source, id, randomUUID(), "I was charged for BK1001 but have no confirmation");
  const db = pool();
  // Force an interruption after copying accounts and reservations.
  await db.query("ALTER TABLE messages ADD CONSTRAINT interrupt CHECK (false)");
  await assert.rejects(importDemo(file), /interrupt/);
  assert.equal((await db.query("SELECT * FROM bookings")).rowCount, 0);
  await db.query("ALTER TABLE messages DROP CONSTRAINT interrupt");
  const counts = await importDemo(file);
  assert.deepEqual(await importDemo(file), counts);
  assert.equal(counts.bookings, 50);
  assert.equal(counts.tickets, 3);
  for (const sql of ["SELECT id,customer FROM bookings ORDER BY id",
    "SELECT id,body,role FROM messages ORDER BY id", "SELECT id,chat,status,summary FROM tickets ORDER BY id"]) {
    assert.deepEqual((await db.query(sql)).rows, source.prepare(sql).all().map(row => ({...row})));
  }
  assert.equal((await db.query("SELECT amount FROM payments WHERE booking='BK1001'")).rows[0].amount, 25000);
  source.close();
  console.log("Import, rollback and repeat verified", counts);
}

async function exercise() {
  const db = pool();
  const a = await register(alice);
  const r = await register("ravi@example.test");
  const agent = await register("agent@example.test");
  assert.equal((await browser()("/api/travel")).status, 401);
  assert.equal((await r("/api/travel?admin=1")).status, 403);
  assert.equal((await a("/api/lab", create("charge"))).status, 403);
  assert.equal((await a("/api/lab", create(), "https://other.invalid")).status, 403);
  const checkout = { action: "book", requestId: randomUUID(), productId: "F001", traveller: "Alice",
    from: "Delhi", city: "Goa", date: "2040-05-01", end: "", people: 2, deluxe: false, payment: "charged" };
  const book = async () => (await a("/api/travel", checkout)).json();
  const [first, second] = await Promise.all([book(), book()]);
  assert.ok(first.id);
  assert.equal(second.id, first.id);
  if (java) await verifyJava(a, checkout);
  const profile = { name: "Alice", email: alice, phone: "0000000000", travellers: ["Friend"] };
  assert.ok((await a("/api/travel", { action: "profile", profile })).ok);
  assert.deepEqual((await (await a("/api/travel")).json()).profile, profile);
  const other = await (await r("/api/travel")).json();
  assert.deepEqual(other.trips, []);
  assert.deepEqual(other.profile.travellers, []);
  const receipt = "/api/travel?receipt=" + first.id;
  assert.equal((await a(receipt)).status, 200);
  assert.equal((await r(receipt)).status, 404);
  assert.equal((await r("/api/travel?admin=1", { action: "status", id: first.id, payment: "refunded" })).status, 403);
  const { id } = await (await a("/api/lab", create())).json();
  const view = "/api/lab?view=customer&chat=" + id;
  const say = (message: string, chatId = id) => ({ action: "send", message, chatId, requestId: randomUUID() });
  assert.equal((await r(view)).status, 404);
  assert.equal((await r("/api/lab", say("my booking"))).status, 404);
  assert.equal((await r("/api/lab?chat=" + id)).status, 403);
  const fact = "chats/" + id + "/bookings/" + first.id + "/payment";
  if (java) {
    assert.equal((await supportAccess(alice, "queue")).status, 403);
    assert.equal((await supportAccess("ravi@example.test", fact)).status, 404);
    assert.equal((await (await supportAccess(alice, fact)).json()).amount, 5700);
  }
  const paymentCheck = say("Check payment for " + first.id);
  assert.ok((await a("/api/lab", paymentCheck)).ok);
  assert.ok((await a("/api/lab", paymentCheck)).ok);
  assert.equal((await db.query("SELECT id FROM runs WHERE chat=$1", [id])).rowCount, 1);
  assert.ok((await a("/api/lab", say("Speak to a person"))).ok);
  if (java) assert.equal((await supportAccess(alice, fact)).status, 404);
  const { rows: [ticket] } = await db.query("SELECT * FROM tickets WHERE chat=$1", [id]);
  const { id: otherChat } = await (await r("/api/lab", create())).json();
  for (const msg of ["Check payment for " + first.id, "Complaint status " + ticket.id]) {
    assert.ok((await r("/api/lab", say(msg, otherChat))).ok);
    const replies = (await db.query("SELECT body FROM messages WHERE chat=$1 AND role='bot'", [otherChat])).rows;
    assert.doesNotMatch(JSON.stringify(replies), /5700|INR|specialist/);
  }
  const claim = { action: "operate", operation: "claim", chatId: id, ticketId: ticket.id, requestId: randomUUID() };
  const queue = "/api/lab?view=queue";
  assert.equal((await r(queue)).status, 403);
  assert.equal((await r("/api/lab", claim)).status, 403);
  const grant = (role: string, team?: string) => staff("test", "agent@example.test", role, team);
  await grant("agent", "hotel");
  if (java) assert.deepEqual((await (await supportAccess("agent@example.test", "queue")).json()).tickets, []);
  assert.equal((await agent("/api/lab", claim)).status, 409);
  await grant("agent");
  assert.ok((await agent("/api/lab", claim)).ok);
  const live = (await agent(queue)).body!.pipeThrough(new TextDecoderStream()).getReader();
  assert.match((await live.read()).value!, /HUMAN/);
  await grant("revoke");
  assert.equal((await live.read()).done, true);
  if (java) assert.equal((await supportAccess("agent@example.test", "queue")).status, 403);
  assert.equal((await agent(queue)).status, 403);
  assert.equal((await agent("/api/lab", claim)).status, 403);

  const social = async (client: ReturnType<typeof browser>, action: string) => {
    const start = await client("/api/auth/" + action, { provider: "test", callbackURL: "/" });
    assert.equal(start.status, 200);
    const callback = await client((await start.json()).url);
    assert.equal(callback.status, 302);
  };
  const separate = browser();
  await social(separate, "sign-in/social");
  assert.equal((await separate("/api/travel")).status, 401);
  await social(a, "link-social");
  await social(separate, "sign-in/social");
  assert.equal((await separate(receipt)).status, 200);
  const cancelled = (await a(view)).body!;
  await cancelled.cancel();
  const customer = (await a(view)).body!.getReader();
  const snapshot = JSON.parse(new TextDecoder().decode((await customer.read()).value).slice(6));
  assert.match(snapshot.messages[1].body, /5700/);
  assert.ok((await a("/api/auth/sign-out", {})).ok);
  assert.ok((await customer.read()).done);
  assert.equal((await a(receipt)).status, 401);
  const reset = async () => {
    await a("/api/auth/request-password-reset", { email: alice, redirectTo: "/login" });
    return { token: new URL(await mail(alice)).pathname.split("/").pop(), newPassword: password + "2" };
  };
  const path = "/api/auth/reset-password";
  const expired = await reset();
  await db.query('UPDATE verification SET "expiresAt"=now()-interval \'1 hour\'');
  assert.equal((await a(path, expired)).status, 400);
  const valid = await reset();
  assert.ok((await a(path, valid)).ok);
  assert.equal((await a(path, valid)).status, 400);
  assert.equal((await separate(receipt)).status, 401);
  const signIn = "/api/auth/sign-in/email";
  assert.ok((await a(signIn, { email: alice, password: valid.newPassword })).ok);
  for (const [client, url, body, table] of [[a, "/api/travel", checkout, "bookings"],
    [r, "/api/lab", create(), "chats"], [agent, signIn, { email: alice, password }, "session"]] as const) {
    await db.query("UPDATE rate_limits SET hits=99");
    const count = async () => (await db.query("SELECT count(*) FROM " + table)).rows[0].count;
    const before = await count();
    const response = await client(url, body);
    assert.equal(response.status, 429);
    assert.ok(response.headers.has("Retry-After"));
    assert.equal(await count(), before);
  }
  await db.query('UPDATE session SET "expiresAt"=now()-interval \'1 hour\'');
  assert.equal((await a(receipt)).status, 401);
  const actions = (await db.query("SELECT * FROM audit")).rows;
  for (const name of ["book","claim","staff.revoke.support","account.link"]) assert.ok(actions.some(e => e.action === name));
  assert.doesNotMatch(JSON.stringify(actions), /Alice|@|Friend|sample-/);
}

async function benchmark() {
  const clients = [];
  for (let i = 0; i < 10; i++) {
    const client = await register("bench" + i + "@example.test");
    const { id } = await (await client("/api/lab", create())).json();
    clients.push({ client, id });
  }
  const read: number[] = [], chat: number[] = [];
  let errors = 0, waiting = 0;
  const sample = setInterval(() => { waiting = Math.max(waiting, pool().waitingCount); }, 5);
  const start = performance.now();
  await Promise.all(clients.map(async ({ client, id }) => {
    for (let i = 0; i < 10; i++) {
      const before = performance.now();
      if (!(await client("/api/travel")).ok) errors++;
      read.push(performance.now() - before);
      const sent = performance.now();
      if (!(await client("/api/lab", { action: "send", message: "What is the baggage policy?",
        requestId: randomUUID(), chatId: id })).ok) errors++;
      chat.push(performance.now() - sent);
    }
  }));
  clearInterval(sample);
  const stats = (values: number[]) => {
    values.sort((a,b) => a-b);
    return { count: values.length, p50: values[49].toFixed(1), p95: values[94].toFixed(1) };
  };
  console.log("Baseline (ms)", { elapsed: Math.round(performance.now() - start), read: stats(read), chat: stats(chat),
    errors, connections: pool().totalCount, peakWaiting: waiting });
  assert.equal(errors, 0);
  const answered = await pool().query("SELECT id FROM runs WHERE chat=ANY($1) AND outcome='answered'", [clients.map(c => c.id)]);
  assert.equal(answered.rowCount, 100);
}

async function check() {
  assert.ok(local() && process.env.TEST_PROVIDER === "1" && process.env.DATABASE_URL);
  // Keep generated test messages offline even when the host uses a live provider.
  for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_PORT", "SMTP_FROM", "MAIL_ENDPOINT", "MAIL_TOKEN", "LOCAL_INBOX"])
    delete process.env[key];
  delete process.env.WAYPOINT_API_URL;
  process.env.AGENT_MODE = "offline";
  const admin = new Pool({ connectionString: process.env.DATABASE_URL });
  const schema = "test_" + randomUUID().replaceAll("-", "");
  let stop: (() => Promise<void>) | undefined;
  if (java) {
    const url = new URL(process.env.DATABASE_URL);
    assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && !url.search);
    await admin.query("CREATE DATABASE " + schema);
    url.pathname = "/" + schema;
    process.env.DATABASE_URL = url.href;
  } else await admin.query("CREATE SCHEMA " + schema);
  try {
    if (java) {
      assert.equal((await pool().query("SELECT current_database()")).rows[0].current_database, schema);
    } else {
      process.env.PGOPTIONS = "-c search_path=" + schema;
      assert.equal((await pool().query("SELECT current_schema()")).rows[0].current_schema, schema);
    }
    await migrate();
    await migrate();
    const inventory = await pool().query("SELECT details FROM inventory ORDER BY id");
    assert.deepEqual(inventory.rows.map(r => r.details), products.toSorted((a, b) => a.id.localeCompare(b.id)));
    assert.equal((await pool().query('SELECT id FROM "user"')).rowCount, 0);
    await generate();
    await generate();
    assert.equal((await pool().query('SELECT id FROM "user"')).rowCount, 1000);
    const fixtures = await importDemo();
    assert.equal(fixtures.chats, Object.keys(scenarios).length);
    assert.deepEqual(await importDemo(), fixtures);
    await pool().query("TRUNCATE chats,profiles,bookings,travellers,tickets CASCADE");
    await migration();
    if (java) stop = await startJava();
    const log = console.info;
    const requests: string[] = [];
    console.info = line => requests.push(line);
    try {
      await exercise();
      await benchmark();
    } finally { console.info = log; }
    assert.ok(requests.length >= 200);
    for (const entry of requests) {
      assert.doesNotMatch(entry, /@|sample-|Friend|Alice|Set-Cookie|Bearer|token=/i);
      assert.ok(JSON.parse(entry).correlation);
    }
    if (java) {
      await stop?.();
      delete process.env.WAYPOINT_API_URL;
      stop = await startJava();
      assert.equal((await pool().query("SELECT count(*)::int FROM waypoint.checkout_inputs")).rows[0].count, 3);
    }
    console.log(java ? "Java travel API and Phase E checks passed" : "Phase E checks passed");
  } finally {
    await stop?.();
    await pool().end();
    if (java) await admin.query("DROP DATABASE " + schema);
    else await admin.query("DROP SCHEMA " + schema + " CASCADE");
    await admin.end();
  }
}
check();
