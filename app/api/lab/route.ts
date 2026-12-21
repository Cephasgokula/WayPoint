import { demo, pool } from "../../../lib/postgres";
import { authorized, fail, limited } from "../../../lib/http";
import { notify as changed, ownsChat, stream as accountStream } from "../../../lib/streams";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { send } from "../../../lib/agent";
import { createChat, openDB } from "../../../lib/db";
import { operate, operations } from "../../../lib/operator";
import { scenarios } from "../../../lib/scenarios";
import { customerSnapshot, sessionChat, snapshot } from "../../../lib/session";
import { bookingId, ticketId } from "../../../lib/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function start() {
  const path = resolve(/*turbopackIgnore: true*/ process.env.DEMO_DB || "data/travel.sqlite");
  mkdirSync(dirname(path), { recursive: true });
  const db = openDB(path);
  // A restarted demo has no live promises for previously running turns.
  db.exec(`UPDATE runs SET outcome='error',
    trace=json_set(trace,'$.decision','Server restarted. Please retry.') WHERE outcome='running'`);
  const subscribers = new Set<() => void>();
  return { db, subscribers, notify: () => subscribers.forEach(push => push()) };
}

const shared = globalThis as typeof globalThis & { travelLab?: ReturnType<typeof start> };
const lab = () => shared.travelLab ??= start();
const requestId = z.uuid();
const chatId = z.uuid();
const message = z.string().trim().min(1).max(1000);
const body = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("new"), scenario: z.enum(Object.keys(scenarios) as (keyof typeof scenarios)[]) }),
  z.strictObject({ action: z.literal("send"), chatId, requestId, message,
    context: z.strictObject({ page: z.string().trim().min(1).max(80), bookingId: bookingId.optional(),
      offerId: z.string().regex(/^[FHC]\d{3}$/).optional() }).optional() }),
  z.strictObject({ action: z.literal("operate"), chatId, ticketId, operation: z.enum(operations),
    message: message.optional(), requestId }),
]);

const error = (status: number) => Response.json({ error: "Could not complete request. Please retry." }, { status });
function milliseconds(value: string | undefined, fallback: number) {
  const ms = Number(value);
  return Number.isSafeInteger(ms) && ms > 0 && ms <= 2147483647 ? ms : fallback;
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return error(415);
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success) return error(400);
  const args = input.data;
  if (!demo()) return authorized(request, "lab." + args.action, async (actor, correlation) => {
    if (args.action === "operate") {
      if (actor.role === "customer") return fail(403);
      const ok = await operate(pool(), args.chatId, args.ticketId, args.operation, args.message, args.requestId,
        { id: actor.id, correlation });
      if (!ok) return fail(409);
      changed(args.chatId);
    } else {
      const rejection = await limited("chat", actor.id, 40);
      if (rejection) return rejection;
      if (args.action === "new") {
        if (args.scenario !== "fast") return fail(403);
        const id = crypto.randomUUID();
        await pool().query("INSERT INTO chats(id,customer) VALUES($1,$2)", [id, actor.id]);
        return Response.json({ id });
      }
      if (!await ownsChat(actor, args.chatId)) return fail(404);
      await send(pool(), args.chatId, args.requestId, args.message, {
        backend: actor.backend, context: args.context, notify: () => changed(args.chatId),
        waitMs: milliseconds(process.env.WAIT_MS, 5000), timeoutMs: milliseconds(process.env.TIMEOUT_MS, 30000),
      });
    }
    return Response.json({ ok: true });
  });
  try {
    const { db, notify } = lab();
    if (args.action === "new") return Response.json({ id: createChat(db, args.scenario) });
    sessionChat(db, args.chatId);
    if (args.action === "operate") {
      if (!await operate(db, args.chatId, args.ticketId, args.operation, args.message, args.requestId)) return error(409);
      notify();
    } else {
      await send(db, args.chatId, args.requestId, args.message, {
        waitMs: milliseconds(process.env.WAIT_MS, 5000),
        timeoutMs: milliseconds(process.env.TIMEOUT_MS, 30000),
        delayMs: 450, notify, context: args.context,
      });
    }
    return Response.json({ ok: true });
  } catch {
    return error(409);
  }
}

export async function GET(request: Request) {
  if (!demo()) return authorized(request, "lab.stream", async actor => {
    const params = new URL(request.url).searchParams;
    if (params.get("view") === "queue") return accountStream(request, actor, "queue");
    if (params.get("view") !== "customer") return fail(403);
    const id = chatId.safeParse(params.get("chat"));
    return id.success ? accountStream(request, actor, id.data) : fail(400);
  });
  const parsed = chatId.safeParse(new URL(request.url).searchParams.get("chat"));
  if (!parsed.success) return error(400);
  const { db, subscribers } = lab();
  const id = parsed.data;
  try { sessionChat(db, id); } catch { return error(404); }
  const view = new URL(request.url).searchParams.get("view") === "customer" ? customerSnapshot : snapshot;
  const encoder = new TextEncoder();
  let cleanup: () => void;
  const stream = new ReadableStream({
    start(controller) {
      const write = (data: string) => controller.enqueue(encoder.encode(data + "\n\n"));
      const push = () => {
        try { write("data: " + JSON.stringify(view(db, id))); }
        catch { cleanup(); }
      };
      const pulse = setInterval(() => write(": ping"), 15000);
      cleanup = () => {
        clearInterval(pulse);
        subscribers.delete(push);
        request.signal.removeEventListener("abort", cleanup);
      };
      subscribers.add(push);
      request.signal.addEventListener("abort", cleanup);
      push();
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no",
  } });
}
