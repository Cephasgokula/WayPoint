import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createChat, openDB, type DB } from "../lib/db";
import { registry, type ToolName } from "../lib/tools";

let db: DB, chatId: string;
beforeEach(() => {
  db = openDB();
  chatId = createChat(db, "charge");
});
afterEach(() => db.close());

function createTicket() {
  return registry.createSupportTicket.execute({ db, chatId, write: true }, registry.createSupportTicket.example);
}

describe.each(Object.keys(registry) as ToolName[])("%s", name => {
  const tool = registry[name];
  it("runs its example and validates the output", () => {
    if (name === "escalateToHuman") expect(createTicket()).toEqual({ ok: true, data: { ticketId: registry.escalateToHuman.example.ticketId } });
    const result = tool.execute({ db, chatId, write: true }, tool.example);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(tool.output.safeParse(result.data).success).toBe(true);
      expect(tool.output.safeParse({ ...result.data, secret: true }).success).toBe(false);
    }
  });
  it("rejects missing fields and spoofed identity", () => {
    for (const args of [{}, { ...tool.example, customer: "C9001" }])
      expect(tool.execute({ db, chatId }, args)).toEqual({ ok: false, code: "INVALID" });
  });
  it("requires a bot session and checks read or write access", () => {
    const forbidden = { ok: false, code: "FORBIDDEN" };
    expect(tool.execute({ db, chatId: "missing" }, tool.example)).toEqual(forbidden);
    if (tool.permission === "handoff") {
      expect(tool.execute({ db, chatId }, tool.example)).toEqual(forbidden);
    } else if (tool.permission === "owner") {
      const args = name === "getTicketStatus" ? { ticketId: "TK9001" } : { bookingId: "BK9001" };
      expect(tool.execute({ db, chatId }, args)).toEqual(forbidden);
    }
    db.prepare("UPDATE chats SET owner='HUMAN'").run();
    expect(tool.execute({ db, chatId, write: true }, tool.example)).toEqual(forbidden);
  });
  it.each(["FAILED", "TIMEOUT"] as const)("simulates %s", failure => {
    expect(tool.execute({ db, chatId, write: true, failure }, tool.example)).toEqual({ ok: false, code: failure });
    expect(db.prepare("SELECT id FROM tickets WHERE chat=?").get(chatId)).toBeUndefined();
  });
});

it("does not transfer a different chat and reuses the same open ticket", () => {
  expect(createTicket()).toEqual(createTicket());
  const ctx = { db, chatId: createChat(db, "hotel"), write: true };
  expect(registry.escalateToHuman.execute(ctx, registry.escalateToHuman.example)).toEqual({ ok: false, code: "FORBIDDEN" });
});

it.each([
  ["getBookingDetails", { bookingId: "BK0000" }],
  ["getTicketStatus", { ticketId: "TK0000" }],
  ["searchPolicies", { query: "surfboards" }],
] as const)("returns a miss for %s", (name, args) => {
  expect(registry[name].execute({ db, chatId }, args)).toEqual({ ok: false, code: "NOT_FOUND" });
});

it("rejects corrupt supplier output", () => {
  db.exec(`UPDATE bookings SET details='{"flight":{"number":"404"}}'`);
  expect(registry.getFlightDetails.execute({ db, chatId }, { bookingId: "BK1002" })).toEqual({ ok: false, code: "FAILED" });
});
