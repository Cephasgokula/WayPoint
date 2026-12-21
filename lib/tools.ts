import type { Backend } from "./backend";
import { z } from "zod";
import { products, today } from "./catalog";
import { listTrips } from "./records";
import { one, rows, type Store } from "./sql";
import { type Chat } from "./db";

const text = z.string().trim().min(1);
export const bookingId = z.string().regex(/^BK\d{4,12}$/);
export const ticketId = z.string().regex(/^TK\d{4,12}$/);
const booking = z.strictObject({ bookingId });
const ticket = z.strictObject({ ticketId });
const date = z.iso.date();
const time = z.iso.datetime({ offset: true });
const priority = z.enum(["normal", "urgent", "emergency"]);
export type Priority = z.infer<typeof priority>;
const handoff = z.strictObject({
  issues: z.array(text).min(1),
  priority,
  team: z.enum(["support", "payments", "hotel", "transport", "safety"]),
  summary: z.strictObject({
    verifiedIds: z.array(z.union([bookingId, ticketId])),
    checks: z.array(text), facts: z.array(text), pendingAction: text,
  }),
});
export type Handoff = z.infer<typeof handoff>;
const codes = ["INVALID", "NOT_FOUND", "FORBIDDEN", "TIMEOUT", "FAILED"] as const;
type Code = typeof codes[number];
type Context = { db: Store; backend?: Backend; chatId: string; write?: boolean; failure?: "FAILED" | "TIMEOUT" };
type Session = { db: Store; chat: Chat; backend?: Backend };
type Result<T> = { ok: true; data: T } | { ok: false; code: Code };

function tool<I extends z.ZodType, O extends z.ZodType>(
  purpose: string, use: string, avoid: string, input: I, output: O,
  example: z.input<I>, run: (session: Session, args: z.output<I>) => unknown,
  permission: "owner" | "session" | "public" | "handoff" = "owner", sideEffects = "none",
) {
  return {
    purpose, use, avoid, input, output, example, permission, sideEffects, errors: codes,
    async execute(ctx: Context, args: unknown): Promise<Result<z.output<O>>> {
      const parsed = input.safeParse(args);
      if (!parsed.success) return { ok: false, code: "INVALID" };
      try {
        const chat = await one(ctx.db, "SELECT * FROM chats WHERE id=?", ctx.chatId) as Chat | undefined;
        if (!chat || chat.owner !== "BOT" || (permission === "handoff" && !ctx.write))
          return { ok: false, code: "FORBIDDEN" };
        if (ctx.failure) return { ok: false, code: ctx.failure };
        const value = await run({ db: ctx.db, chat, backend: ctx.backend }, parsed.data);
        if (value === undefined) return { ok: false, code: "NOT_FOUND" };
        if (value === "FORBIDDEN") return { ok: false, code: value };
        return { ok: true, data: output.parse(value) };
      } catch {
        return { ok: false, code: "FAILED" };
      }
    },
  };
}

function lookup<O extends z.ZodType>(field: string, purpose: string, use: string, avoid: string, schema: O) {
  return tool(purpose, use, avoid, booking, schema, { bookingId: "BK1002" },
    async ({ db, chat, backend }, { bookingId }) => {
      if (backend) return backend.read(`chats/${chat.id}/bookings/${bookingId}/${field}`);
      const row = "prepare" in db
        ? await one(db, "SELECT customer,details FROM bookings WHERE id=?", bookingId)
        : await one(db, "SELECT customer,details FROM booking_records WHERE id=? AND customer=?", bookingId, chat.customer);
      if (!row) return;
      if (row.customer !== chat.customer) return "FORBIDDEN";
      const data = JSON.parse(String(row.details))[field];
      if (field === "driver" && bookingId === "BK1003") {
        if (chat.scenario === "delay") return { ...data, state: "15 minutes late", eta: "2030-05-04T12:15:00+05:30" };
        if (chat.scenario === "unreachable" || chat.scenario === "cancelled")
          return { ...data, state: chat.scenario };
      }
      return data;
    });
}

export const registry = {
  listTrips: tool("List this traveller’s bookings", "Upcoming trips and booking history", "Other travellers",
    z.strictObject({ scope: z.enum(["upcoming", "all"]) }),
    z.strictObject({ trips: z.array(z.strictObject({ id: bookingId, kind: text, name: text, city: text, date, status: text })) }),
    { scope: "upcoming" }, async ({ db, chat }, { scope }) => {
      const day = today();
      return { trips: (await listTrips(db, chat.customer))
        .filter(t => scope === "all" || t.status === "confirmed" && t.date >= day)
        .sort((a,b) => a.date.localeCompare(b.date))
        .map(({ id, kind, name, city, date, status }) => ({ id, kind, name, city, date, status })) };
    }, "session"),
  getOfferDetails: tool("Check a displayed offer", "Pre-booking questions", "Confirming an existing booking",
    z.strictObject({ offerId: z.string().regex(/^[FHC]\d{3}$/) }),
    z.strictObject({ name: text, kind: text, price: z.number().nonnegative(), description: text,
      features: z.array(text), time: z.string(), duration: z.string() }),
    { offerId: "F001" }, (_, { offerId }) => {
      const offer = products.find(p => p.id === offerId);
      if (!offer) return;
      const { name, kind, price, description, features, time, duration } = offer;
      return { name, kind, price, description, features, time, duration };
    }, "public"),
  getBookingDetails: lookup("booking", "Verify reservation and dates", "Reservation or payment checks", "Inferring a charge",
    z.strictObject({ status: text, start: date, end: date })),
  getPaymentStatus: lookup("payment", "Read payment ledger", "Charge or missing confirmation", "Confirming a reservation",
    z.strictObject({ status: z.enum(["charged", "pending", "failed"]), amount: z.number().nonnegative(),
      currency: z.string().regex(/^[A-Z]{3}$/), balance: z.number().nonnegative() })),
  getRefundStatus: lookup("refund", "Track a refund", "Existing refund inquiry", "Issuing a refund",
    z.strictObject({ state: text, date: date.optional() })),
  getHotelDetails: lookup("hotel", "Verify property confirmation", "Denied check-in", "Promising admission",
    z.strictObject({ property: text, confirmation: text })),
  getFlightDetails: lookup("flight", "Read flight schedule", "Departure and flight status", "Rebooking",
    z.strictObject({ number: text, departure: time, status: text })),
  getDriverStatus: lookup("driver", "Read pickup dispatch", "Late or upcoming pickup", "Estimating unreported arrival",
    z.strictObject({ scheduled: time, state: text, eta: time.optional() })),
  getItinerary: lookup("itinerary", "List dated stops", "Trip plan", "Changing stops",
    z.strictObject({ stops: z.array(z.strictObject({ date, place: text })).min(1)
      .refine(stops => stops.every((s, i) => !i || s.date >= stops[i - 1].date)) })),
  searchPolicies: tool("Find a mock policy", "General FAQ", "Booking-specific promises",
    z.strictObject({ query: text.max(1000) }), z.strictObject({ id: text, policy: text }), { query: "baggage" },
    ({ db }, { query }) => one(db, "SELECT id,policy FROM policies WHERE lower(?) LIKE '%' || keyword || '%' ORDER BY id LIMIT 1", query),
    "public"),
  getTicketStatus: tool("Read public support update", "Complaint tracking", "Internal notes", ticket,
    z.strictObject({ status: z.enum(["open", "resolved"]), publicUpdate: text }), { ticketId: "TK1001" },
    async ({ db, chat }, { ticketId }) => {
      const row = "prepare" in db
        ? await one(db, "SELECT customer,status,publicUpdate FROM tickets WHERE id=?", ticketId)
        : await one(db, `SELECT customer,status,publicUpdate AS "publicUpdate" FROM tickets WHERE id=? AND customer=?`,
          ticketId, chat.customer);
      if (!row) return;
      if (row.customer !== chat.customer) return "FORBIDDEN";
      return { status: row.status, publicUpdate: row.publicUpdate };
    }),
  createSupportTicket: tool("Record unresolved work", "Before transferring", "Resolved or unverified lookups",
    handoff, ticket, {
      issues: ["payment"], priority: "normal", team: "payments",
      summary: { verifiedIds: ["BK1001"], checks: ["getPaymentStatus"], facts: ["charged"], pendingAction: "Review payment" },
    }, async ({ db, chat }, args) => {
      const previous = await one(db, "SELECT id FROM tickets WHERE chat=? AND status='open'", chat.id);
      const id = previous?.id ?? "TK" + ("prepare" in db
        ? 10000 + Number((await one(db, "SELECT MAX(rowid) AS n FROM tickets"))?.n ?? 0)
        : (await one(db, "SELECT nextval('ticket_number') AS n")).n);
      const summary = { ...args.summary, transcript: "/?chat=" + chat.id };
      await rows(db, `INSERT INTO tickets(id,chat,customer,publicUpdate,issues,priority,team,summary,updated)
        VALUES(?,?,?,'Waiting for a specialist.',?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET issues=excluded.issues, priority=excluded.priority,
        team=excluded.team,summary=excluded.summary,updated=excluded.updated WHERE tickets.chat=excluded.chat`,
        id, chat.id, chat.customer, JSON.stringify(args.issues), args.priority, args.team, JSON.stringify(summary), Date.now());
      return { ticketId: id };
    }, "handoff", "Create or refresh the chat's open ticket"),
  escalateToHuman: tool("Transfer chat ownership", "After ticket creation", "Missing or unrelated ticket",
    ticket.extend({ reason: text }), z.strictObject({ owner: z.literal("QUEUE") }),
    { ticketId: "TK10002", reason: "Review payment" }, async ({ db, chat }, args) => {
      const row = await one(db, "SELECT chat,customer,status FROM tickets WHERE id=?", args.ticketId);
      if (!row) return;
      if (row.chat !== chat.id || row.customer !== chat.customer || row.status !== "open") return "FORBIDDEN";
      await rows(db, "UPDATE tickets SET reason=? WHERE id=?", args.reason, args.ticketId);
      await rows(db, "UPDATE chats SET owner='QUEUE' WHERE id=?", chat.id);
      return { owner: "QUEUE" };
    }, "handoff", "Set owner to QUEUE and record reason"),
};

export type ToolName = keyof typeof registry;
export type ReadTool = Exclude<ToolName, "createSupportTicket" | "escalateToHuman">;
