import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../app/api/travel/route";
import { cities, products, quote, type TravelData } from "../lib/catalog";
import { createChat, type DB } from "../lib/db";
import { registry } from "../lib/tools";
import { seedTravel } from "../lib/travel";

const shared = globalThis as typeof globalThis & { travelStore?: DB };
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "travel-portal-"));
  vi.stubEnv("DEMO_DB", join(dir, "portal.sqlite"));
});
function close() {
  shared.travelStore?.close();
  delete shared.travelStore;
}
afterEach(() => {
  close();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true });
});

const url = "http://localhost/api/travel";
const state = async (admin = false): Promise<TravelData> => (await GET(new Request(url + (admin ? "?admin=1" : "")))).json();
function post(body: object, admin = false) {
  return POST(new Request(url + (admin ? "?admin=1" : ""), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
}
function booking() {
  return { action: "book", productId: "F001", from: "Delhi", city: "Goa", date: "2040-05-01",
    end: "2040-05-04", people: 2, traveller: "Maya", payment: "charged", deluxe: false, requestId: randomUUID() };
}

it("seeds the full catalogue once and keeps customer data separate from the admin view", async () => {
  const initial = await state();
  seedTravel(shared.travelStore!);
  close();
  expect(await state()).toEqual(initial);
  expect(initial.adminTrips).toEqual([]);
  expect(initial.trips.map(t => t.id)).not.toContain("BK9001");
  expect(initial.trips.map(t => t.status)).toEqual(expect.arrayContaining(["completed", "cancelled", "confirmed"]));
  expect((await state(true)).adminTrips).toHaveLength(50);
  expect(shared.travelStore!.prepare("SELECT count(*) AS n FROM profiles").get()?.n).toBe(10);
  expect(cities).toHaveLength(30);
  expect(new Set(products.map(p => p.id)).size).toBe(750);
  expect(products.filter(p => p.kind === "flight")).toHaveLength(500);
  expect(products.filter(p => p.kind === "cab")).toHaveLength(100);
  for (const city of cities) expect(products.filter(p => p.kind === "hotel" && p.city === city)).toHaveLength(5);
});

it.each([
  ["F001", 5700, "getFlightDetails"],
  ["H007", Math.round(4720 * 1.3 * 3), "getHotelDetails"],
  ["C001", 790, "getDriverStatus"],
] as const)("saves one %s checkout across retries and exposes it to the agent", async (productId, amount, tool) => {
  const input = { ...booking(), productId, from: productId.startsWith("C") ? "Goa airport" : "Delhi", deluxe: productId.startsWith("H") };
  const [a, b] = await Promise.all([post(input), post(input)]);
  const { id } = await a.json();
  expect(await b.json()).toEqual({ id });
  expect(quote(products.find(p => p.id === productId)!, 2, input.date, input.end, input.deluxe)).toBe(amount);
  close();
  expect((await state()).trips[0]).toMatchObject({ id, productId, amount, status: "confirmed", traveller: "Maya" });
  expect((await state(true)).adminTrips).toHaveLength(51);
  const db = shared.travelStore!;
  const ctx = { db, chatId: createChat(db, "fast") };
  expect((await registry[tool].execute(ctx, { bookingId: id })).ok).toBe(true);
  expect(await registry.getPaymentStatus.execute(ctx, { bookingId: id })).toMatchObject({
    ok: true, data: { amount, currency: "INR", status: "charged" },
  });
});

it("persists the current customer's saved travellers after reopening the database", async () => {
  const profile = { ...(await state()).profile, name: "Ava Roy", travellers: ["Arun", "Dev"] };
  expect((await post({ action: "profile", profile })).ok).toBe(true);
  close();
  expect((await state()).profile).toEqual(profile);
});

it("updates payment, booking and refund records together in the admin simulator", async () => {
  const { id } = await (await post({ ...booking(), payment: "failed" })).json();
  const status = { action: "status", id, payment: "pending" };
  expect((await post(status)).status).toBe(403);
  expect((await state()).trips[0]).toMatchObject({ id, payment: "failed", status: "unconfirmed" });
  const db = shared.travelStore!;
  const ctx = { db, chatId: createChat(db, "fast") };
  for (const [payment, expected] of [["pending", "pending"], ["charged", "confirmed"], ["refunded", "cancelled"]]) {
    expect((await post({ ...status, payment }, true)).ok).toBe(true);
    expect((await state()).trips[0]).toMatchObject({ id, payment, status: expected });
    expect(await registry.getBookingDetails.execute(ctx, { bookingId: id })).toMatchObject({ ok: true, data: { status: expected } });
  }
  expect(await registry.getRefundStatus.execute(ctx, { bookingId: id })).toMatchObject({ ok: true, data: { state: "processed" } });
});

it.each([{ amount: 1 }, { customer: "C9001" }, { date: "2020-01-01" }, { date: "2040-02-31" },
  { city: "Delhi" }, { from: "" }, { people: 0 }, { people: 10 }, { traveller: " " }, { productId: "X" },
  { productId: "H001" }, { productId: "H007", end: "2040-04-01" }, { productId: "C001", people: 5 },
  { productId: "C001", from: "Delhi airport" }, { productId: "C016", from: "Goa airport" }, { productId: "F041" },
])("rejects malformed or untrusted checkout %j", async bad => {
  expect((await post({ ...booking(), ...bad })).status).toBe(400);
  expect((await state(true)).adminTrips).toHaveLength(50);
});
