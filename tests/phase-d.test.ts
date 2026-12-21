import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET, POST } from "../app/api/lab/route";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createChat, type DB, openDB } from "../lib/db";
import { send } from "../lib/agent";
import { customerSnapshot, snapshot } from "../lib/session";
import { applyAction, seedTravel } from "../lib/travel";
import type { TravelContext } from "../lib/context";

let db: DB, chat: string;
beforeEach(() => {
  vi.stubEnv("AGENT_MODE", "offline");
  db = openDB();
  seedTravel(db);
  chat = createChat(db, "fast");
});
afterEach(() => {
  db.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function ask(message: string, context: TravelContext = { page: "trips" }) {
  await send(db, chat, crypto.randomUUID(), message, { context });
  return snapshot(db, chat).runs[0].trace;
}

it("lists only the traveller's upcoming trips and remembers references across follow-ups", async () => {
  const first = await ask("Show my upcoming trips");
  expect(first.reply).toContain("BK1002");
  expect(first.reply).not.toMatch(/BK9001|BK1001/);
  expect(JSON.stringify(first.events)).not.toContain("BK1002");
  expect((await ask("What time is my flight?")).reply).toContain("SK 482");
  expect((await ask("And my airport pickup?")).reply).toContain("12:00");
  await ask("Can you change it?");
  expect(snapshot(db, chat).tickets[0].summary.verifiedIds).toEqual(["BK1003"]);
  expect(customerSnapshot(db, chat)).toMatchObject({ chat: { owner: "QUEUE" }, pending: false, error: false });
  expect(Object.keys(customerSnapshot(db, chat)).sort()).toEqual(["chat", "error", "messages", "pending"]);
  expect(snapshot(db, chat).chats).toContainEqual({ id: chat, preview: "Can you change it?" });
});

it("rechecks the same booking after checkout and after an admin update", async () => {
  const trip = applyAction(db, {
    action: "book", requestId: crypto.randomUUID(), productId: "F001", people: 1, traveller: "Mock",
    city: "Delhi", from: "Mumbai", payment: "charged", date: "2031-02-03", end: "", deluxe: false,
  });
  if (!trip || !("id" in trip)) throw new Error("Expected booking");
  const flight = await ask("My flight details?", { page: "trips", bookingId: trip.id });
  expect(flight.reply).toContain("2031-02-03T05:15");
  expect((await ask("And the hotel?")).reply).toMatch(/couldn’t find a stay/);
  applyAction(db, { action: "status", id: trip.id, payment: "refunded" });
  expect((await ask("What about my refund?")).reply).toContain("processed");
  db.prepare("UPDATE bookings SET customer='C9001' WHERE id=?").run(trip.id);
  expect((await ask("Is it confirmed?")).reply).toContain("couldn’t verify");
  chat = createChat(db, "fast");
  expect((await ask("What's the refund status?")).missing).toEqual(["booking ID"]);
});

it("uses catalog data before checkout and rejects foreign booking context", async () => {
  const offer = await ask("What is included?", { page: "checkout", offerId: "H001" });
  expect(offer.reply).toMatch(/Courtyard.*INR 3250.*Breakfast/);
  const foreign = await ask("My flight?", { page: "trips", bookingId: "BK9001" });
  expect(foreign.reply).not.toMatch(/SK 482|9001/);
  expect(foreign.missing).toEqual(["booking ID"]);
});

const grounded = "Here’s what I found.\n{{facts}}\nCan I help with anything else?";
const invented = "Free upgrade confirmed!";
it.each([["openai", grounded], ["openai", invented], ["groq", grounded], ["groq", invented]])(
  "accepts only grounded %s phrasing and preserves actual facts for %s", async (provider, output) => {
    vi.stubEnv("AGENT_MODE", provider);
    vi.stubEnv(provider.toUpperCase() + "_API_KEY", "mock-key");
    const retriever = vi.fn(async (_url: string, options: RequestInit) => {
      const data = JSON.parse(String(options.body));
      const content = data.response_format ? '{"issues":[{"intent":"flight","id":null}]}' : output;
      return Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 12, completion_tokens: 4 } });
    });
    vi.stubGlobal("fetch", retriever);
    const trace = await ask("Flight status?", { page: "trips", bookingId: "BK1002" });
    expect(trace.reply).toContain("SK 482");
    expect(trace.reply).not.toContain("upgrade");
    expect(trace.usage).toMatchObject({ input: 24, output: 8, source: output === grounded ? provider : "fallback" });
    expect(retriever).toHaveBeenCalledTimes(2);
    expect(retriever.mock.calls[1][1].body).not.toMatch(/BK1002|SK 482|mock-key/);
  });

it("streams only customer messages and status, restoring verified context after reopening SQLite", async () => {
  const directory = mkdtempSync(join(tmpdir(), "travel-context-"));
  const path = join(directory, "customer.sqlite");
  vi.stubEnv("DEMO_DB", path);
  const shared = globalThis as typeof globalThis & { travelLab?: { db: DB } };
  const url = "http://localhost/api/lab";
  const post = (body: object) => POST(new Request(url, { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  try {
    const { id } = await (await post({ action: "new", scenario: "fast" })).json();
    const input = { action: "send", chatId: id, requestId: crypto.randomUUID(), message: "Check this booking" };
    expect((await post({ ...input, context: { page: "My trips", customer: "C9001" } })).status).toBe(400);
    expect((await post({ ...input, context: { page: "My trips", bookingId: "BK1002" } })).ok).toBe(true);
    shared.travelLab?.db.close();
    delete shared.travelLab;
    expect((await post({ ...input, message: "What’s the status?", requestId: crypto.randomUUID(),
      context: { page: "Payments" } })).ok).toBe(true);
    const stream = (await GET(new Request(url + "?view=customer&chat=" + id))).body!.getReader();
    const update = JSON.parse(new TextDecoder().decode((await stream.read()).value).slice(6));
    await stream.cancel();
    expect(update.messages.at(-1).body).toContain("INR 25000");
    expect(update).toMatchObject({ pending: false, error: false });
    expect(update).not.toHaveProperty("runs");
    expect(update).not.toHaveProperty("tickets");
    expect(update).not.toHaveProperty("chats");
  } finally {
    shared.travelLab?.db.close();
    delete shared.travelLab;
    rmSync(directory, { recursive: true });
  }
});

it("resumes a missing ID when the traveller opens their booking", async () => {
  expect((await ask("Check my payment", {page:"Explore"})).missing).toEqual(["booking ID"]);
  const answer = await ask("Check this booking", {page:"My trips", bookingId:"BK1002"});
  expect(answer.reply).toContain("INR 25000");
  expect(answer.reason).toBe("");
  expect(snapshot(db, chat).tickets).toHaveLength(0);
});

it("shares only a verified current booking with support", async () => {
  await ask("Check this booking", {page:"My trips", bookingId:"BK1002"});
  await ask("Speak to a person");
  expect(snapshot(db, chat).tickets[0].summary.verifiedIds).toEqual(["BK1002"]);
  chat = createChat(db, "fast");
  await ask("Speak to a person", {page:"My trips", bookingId:"BK9001"});
  expect(snapshot(db, chat).tickets.find(t => t.chat === chat)?.summary.verifiedIds).toEqual([]);
});
