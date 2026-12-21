import type { Backend } from "./backend";
import { answer, composeReply } from "./answers";
import { contextualize, readMemory, remember, type TravelContext } from "./context";
import type { Pool } from "pg";
import type { DB, Chat } from "./db";
import { one, rows, chatTransaction, type Store } from "./sql";
import { addMessage } from "./operator";
import { classify, classifyOnline, ids, type Issue, missing, resume, routes, type Usage, usage, shouldClassifyOnline } from "./routing";
import { type Handoff, type Priority, registry, type ToolName } from "./tools";

type Outcome = "running" | "answered" | "waiting" | "transferred" | "forwarded" | "superseded" | "error";
type Event = { tool: ToolName; args: object; result: object; duration: number };
export type Trace = {
  intents: string[]; priority: Priority; missing: string[]; plan: string[]; events: Event[];
  decision: string; reason: string; reply: string; usage: Usage; waited: boolean; duration: number;
};
export type Run = { id: number; outcome: Outcome; started: number; trace: Trace };
type Options = { backend?: Backend; context?: TravelContext; waitMs?: number; timeoutMs?: number; delayMs?: number; notify?: () => void };
const activeTurns = new Map<string, AbortController>();
const waitMessage = "I’m still checking this for you.";
const handoffPlan = ["createSupportTicket", "escalateToHuman"];
const unique = <T,>(values: T[]) => [...new Set(values)];
const mask = (id: string) => id.slice(0, 2) + "••" + id.slice(-2);

function teamFor(intents: string[]): Handoff["team"] {
  if (intents.includes("emergency")) return "safety";
  if (intents.includes("hotel")) return "hotel";
  if (intents.includes("pickup")) return "transport";
  if (intents.some(v => ["payment", "refund"].includes(v))) return "payments";
  return "support";
}

function makeTrace(issues: Issue[], tokens: Usage): Trace {
  const intents = unique(issues.map(i => i.intent));
  const priority = intents.includes("emergency") ? "emergency" : intents.includes("hotel") ? "urgent" : "normal";
  const fields = unique(issues.flatMap(i => missing(i) ?? []));
  const repeated = issues.some(i => missing(i) && i.asked);
  const direct = intents.includes("emergency") || intents.includes("human") || intents.includes("action") || repeated;
  const plan = direct ? [...handoffPlan] : issues.flatMap(i => i.facts || missing(i) ? [] : routes[i.intent]);
  if (!direct) {
    if (intents.includes("hotel") && !fields.length) plan.push(...handoffPlan);
    else plan.push(fields.length ? "Ask for " + fields.join(" and ") : "Reply to customer");
  }
  return { intents, priority, missing: direct ? [] : fields, plan, events: [], decision: "Checking", reason: "",
    reply: "", usage: tokens, waited: false, duration: 0 };
}

export async function send(db: DB | Pool, chatId: string, requestId: string, message: string, options: Options = {}) {
  const started = Date.now();
  const context = options.context;
  const local = classify(message);
  const notify = options.notify ?? (() => {});
  const online = shouldClassifyOnline(local);
  const initial = await chatTransaction(db, chatId, async db => {
    const chat = await one(db, "SELECT * FROM chats WHERE id=?", chatId) as Chat;
    if (!chat) throw new Error("Chat not found");
    if (await one(db, "SELECT id FROM messages WHERE chat=? AND requestId=?", chatId, requestId)) return;
    const memory = await readMemory(db, chatId);
    const previous: Issue[] = JSON.parse(chat.issues);
    const issues = resume(previous, contextualize(local, message, memory, context), message);
    const trace = makeTrace(issues, usage("offline"));
    const active = await one(db, "SELECT id,trace FROM runs WHERE chat=? AND outcome='running'", chatId);
    if (active) {
      if (!["emergency", "human"].includes(local[0].intent)) throw new Error("Turn in progress");
      const interrupted: Trace = JSON.parse(String(active.trace));
      trace.intents = unique([...trace.intents, ...interrupted.intents]);
      interrupted.decision = "Superseded by immediate handoff";
      await rows(db, "UPDATE runs SET outcome='superseded',trace=? WHERE id=?", JSON.stringify(interrupted), active.id);
    }
    await addMessage(db, chatId, "customer", message, requestId);
    const forwarded = chat.owner !== "BOT";
    if (forwarded) {
      if (trace.priority !== "emergency" && /\burgent\b|asap/i.test(message)) trace.priority = "urgent";
      trace.missing = [];
      trace.plan = ["Forward to support"];
      trace.decision = "Forwarded silently";
      await rows(db, `UPDATE tickets SET priority=CASE WHEN priority='emergency' OR ?='normal' THEN priority ELSE ? END,
        updated=? WHERE rowid=(SELECT max(rowid) FROM tickets WHERE chat=?)`, trace.priority, trace.priority, started, chatId);
    } else if (online) {
      trace.plan = ["Classify request"];
      trace.decision = "Classifying";
    }
    const row = await one(db, "INSERT INTO runs(chat,requestId,started,outcome,trace) VALUES(?,?,?,?,?) RETURNING id", chatId, requestId, started, forwarded ? "forwarded" : "running", JSON.stringify(trace));
    return { chat, memory, previous, issues, trace, runId: Number(row.id), forwarded };
  });
  notify();
  if (!initial || initial.forwarded) return;
  const { chat, memory, previous, runId } = initial;
  let { trace, issues } = initial;
  const isActive = async (db: Store) => !!(await one(db, `SELECT 1 FROM runs JOIN chats ON chats.id=runs.chat
    WHERE runs.id=? AND outcome='running' AND owner='BOT'`, runId));
  async function save(outcome: Outcome = "running", store: Store = db) {
    trace.duration = Date.now() - started;
    await rows(store, "UPDATE runs SET outcome=?,trace=? WHERE id=? AND outcome='running'", outcome, JSON.stringify(trace), runId);
  }
  activeTurns.get(chatId)?.abort();
  const controller = new AbortController();
  activeTurns.set(chatId, controller);
  function stop() {
    if (activeTurns.get(chatId) === controller) activeTurns.delete(chatId);
    controller.abort();
  }
  async function finish(db: Store, outcome: Outcome, reply: string, decision: string, pending: Issue[] = []) {
    trace.reply = reply;
    trace.decision = decision;
    if (reply) await addMessage(db, chatId, "bot", reply);
    await rows(db, "UPDATE chats SET issues=? WHERE id=?", JSON.stringify(pending), chatId);
    await save(outcome, db);
  }
  const facts = () => issues.flatMap(i => i.facts ?? []);
  let composed = "";
  const prefix = () => facts().length ? facts().join(" ") + " " : "";

  async function complete(reason = "", reply = "", pending = false) {
    stop();
    if (!await isActive(db)) return;
    if (reason) {
      trace.reason = reason;
      trace.plan = [...trace.events.map(e => e.tool), ...handoffPlan];
      trace.decision = "Transferring";
      await save();
      notify();
    }
    try {
      await chatTransaction(db, chatId, async db => {
        if (!await isActive(db)) return;
        if (!reason) {
          await remember(db, chatId, memory, issues);
          await finish(db, pending ? "waiting" : "answered", composed || (prefix() + reply).trim(), pending ? "Awaiting customer" : "Answered", pending ? issues : []);
          return;
        }
        const prior = context && (ids(message).find(id => id.startsWith("BK")) ?? context.bookingId ?? memory.booking);
        const known = prior && trace.intents.some(i => ["action", "human", "emergency"].includes(i)) &&
          await one(db, "SELECT 1 FROM bookings WHERE id=? AND customer=?", prior, chat.customer);
        const args: Handoff = {
          issues: trace.intents, priority: trace.priority, team: teamFor(trace.intents),
          summary: {
            verifiedIds: unique([...issues.flatMap(i => i.facts?.length && i.id ? [i.id] : []), ...(known && prior ? [prior] : [])]),
            checks: unique([...issues.flatMap(i => i.checks ?? []), ...trace.events.map(e => e.tool)]),
            facts: facts(), pendingAction: reason,
          },
        };
        const ctx = { db, chatId, write: true };
        let at = Date.now();
        const created = await registry.createSupportTicket.execute(ctx, args);
        trace.events.push({ tool: "createSupportTicket", args: { ...args, summary: "[redacted]" },
          result: created.ok ? { ticketId: mask(created.data.ticketId) } : created, duration: Date.now() - at });
        if (!created.ok) throw new Error();
        const { ticketId } = created.data;
        const simulate = chat.scenario === "writeFailure" &&
          !await one(db, "SELECT 1 FROM runs WHERE chat=? AND outcome='error'", chatId);
        at = Date.now();
        const transfer = await registry.escalateToHuman.execute({ ...ctx, failure: simulate ? "FAILED" : undefined }, { ticketId, reason });
        trace.events.push({ tool: "escalateToHuman", args: { ticketId: mask(ticketId), reason },
          result: transfer, duration: Date.now() - at });
        if (!transfer.ok) throw new Error();
        await finish(db, "transferred", prefix() + `I’ve sent this to ${args.team === "support" ? "support" : "the " + args.team + " team"}. Your ticket is ${ticketId}.`, "Queued for support");
      });
    } catch {
      // Rollback removes both ownership changes and any uncommitted acknowledgment.
      trace.reply = "";
      trace.decision = "Could not save. Please retry.";
      if (await isActive(db)) await save("error");
    }
    notify();
  }
  const timeoutMs = options.timeoutMs ?? 30000;
  let deadlineWork: Promise<void> | undefined;
  function timedOut() {
    if (Date.now() - started < timeoutMs) return false;
    deadlineWork ??= complete("Processing deadline reached");
    return true;
  }
  const direct = trace.intents.find(i => ["human", "emergency", "action"].includes(i));
  if (direct) {
    await complete(direct === "emergency" ? "Emergency assistance" : direct === "action" ? "Requested booking or payment action" : "Customer requested a person");
    return;
  }
  if (trace.intents.includes("blocked")) {
    await complete("", "I can only check travel details for this session.");
    return;
  }

  const waitTimer = setTimeout(async () => {
    await chatTransaction(db, chatId, async db => {
      if (!await isActive(db) || trace.waited) return;
      trace.waited = true;
      await addMessage(db, chatId, "bot", waitMessage);
      await save("running", db);
    });
    notify();
  }, Math.max(0, (options.waitMs ?? 5000) - (Date.now() - started)));
  const deadline = setTimeout(() => { deadlineWork ??= complete("Processing deadline reached"); }, Math.max(0, timeoutMs - (Date.now() - started)));

  controller.signal.addEventListener("abort", () => {
    clearTimeout(waitTimer);
    clearTimeout(deadline);
  }, { once: true });

  try {
    if (online) {
      const result = await classifyOnline(message, previous, local, controller.signal);
      if (!await isActive(db) || timedOut()) return;
      issues = resume(previous, contextualize(result.issues, message, memory, context), message);
      trace = { ...makeTrace(issues, result.tokens), waited: trace.waited };
      await save();
      notify();
    }
    if (issues.some(i => missing(i) && i.asked)) return complete("Repeated ambiguity");
    if (issues.some(i => !i.facts && !missing(i))) {
      const delay = chat.scenario === "slow" ? 8000 : chat.scenario === "timeout" ? 31000 : options.delayMs ?? 0;
      if (delay) await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, delay);
        controller.signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
      });
    }
    if (!await isActive(db) || timedOut()) return;
    let reason = "";
    let invalid = false;
    for (const issue of issues) {
      if (issue.facts || missing(issue)) continue;
      const checks = routes[issue.intent];
      const results: string[] = [];
      let charged = false;
      for (const tool of checks) {
        const args = tool === "listTrips" ? { scope: /\b(all|history|past|previous)\b/i.test(message) ? "all" : "upcoming" } :
          tool === "getOfferDetails" ? { offerId: issue.offerId } :
          tool === "searchPolicies" ? { query: message } :
          tool === "getTicketStatus" ? { ticketId: issue.id } : { bookingId: issue.id };
        const at = Date.now();
        const result = await registry[tool].execute({ db, chatId, backend: options.backend, failure: chat.scenario === "failure" ? "FAILED" : undefined }, args);
        const privateMiss = !["searchPolicies", "getOfferDetails", "listTrips"].includes(tool) && !result.ok && ["NOT_FOUND", "FORBIDDEN"].includes(result.code);
        trace.events.push({ tool, duration: Date.now() - at,
          args: issue.id ? { [Object.keys(args)[0]]: mask(issue.id) } : tool === "searchPolicies" ? { query: "[redacted]" } : args,
          result: privateMiss ? { ok: false, code: "NOT_FOUND" } :
            result.ok && "trips" in result.data ? { count: result.data.trips.length } :
            result.ok && "publicUpdate" in result.data ? { ...result.data, publicUpdate: "[redacted]" } : result });
        if (!result.ok) {
          if (privateMiss && issue.id && result.code === "NOT_FOUND" &&
              ["stay", "flight", "pickup"].includes(issue.intent) &&
              await one(db, "SELECT 1 FROM bookings WHERE id=? AND customer=?", issue.id, chat.customer)) {
            results.push(`I couldn’t find a ${issue.intent} linked to this booking.`);
          } else if (privateMiss) {
            if (issue.correction) reason = "Could not verify after correction";
            invalid = true;
            issue.correction = true;
            delete issue.id;
          } else reason = result.code === "NOT_FOUND" ? "No matching policy" : "Supplier check failed";
          break;
        }
        const d = result.data;
        results.push(answer(tool, d));
        if ("trips" in d) {
          const next: Issue["next"] = { booking: d.trips[0]?.id };
          for (const t of d.trips) {
            const type = t.kind === "cab" ? "pickup" : t.kind === "hotel" ? "stay" : "flight";
            next[type] ??= t.id;
          }
          issue.next = next;
        }
        if ("balance" in d) charged = d.status === "charged";
        if ("start" in d && issue.intent === "payment" && !["completed", "cancelled"].includes(d.status) && charged !== (d.status === "confirmed"))
          reason = "Payment and booking disagree";
        if ("confirmation" in d && issue.intent === "hotel") reason = "Hotel check-in refused";
        if ("scheduled" in d && ["unreachable", "cancelled"].includes(d.state)) reason = "Pickup unavailable";
      }
      if (results.length) { issue.facts = results; issue.checks = [...checks]; }
      await save();
      notify();
    }
    if (timedOut()) return;
    if (reason) return complete(reason);
    trace.missing = unique(issues.flatMap(i => missing(i) ?? []));
    if (trace.missing.length) {
      for (const issue of issues) if (missing(issue)) issue.asked = true;
      const prompt = trace.missing.includes("clarification") ? "Could you describe what you need help with?" :
        "Please send your " + trace.missing.join(" and ") + ".";
      trace.plan = [...trace.events.map(e => e.tool), "Ask for " + trace.missing.join(" and ")];
      await complete("", (invalid ? "I couldn’t verify that ID. " : "") + prompt, true);
    } else {
      if (context && facts().length && !trace.intents.includes("ticket")) {
        const response = await composeReply(facts(), trace.usage, trace.intents, message, controller.signal);
        if (!await isActive(db) || timedOut()) return;
        composed = response.reply;
        trace.usage = response.tokens;
      }
      await complete();
    }
  } finally {
    stop();
    await deadlineWork;
  }
}
