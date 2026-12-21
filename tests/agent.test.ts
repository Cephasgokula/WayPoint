import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { send, type Trace } from "../lib/agent";
import { createChat, type DB, getChat, openDB } from "../lib/db";
import { operate } from "../lib/operator";
import { scenarios, type Scenario } from "../lib/scenarios";
import { registry, type ToolName } from "../lib/tools";

let db: DB, chat: string;
let seq = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("AGENT_MODE", "offline");
  vi.stubEnv("INPUT_USD_PER_MILLION", undefined);
  vi.stubEnv("OUTPUT_USD_PER_MILLION", undefined);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Network forbidden"); }));
  db = openDB();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  db.close();
});

const owner = () => getChat(db, chat)!.owner;
const messages = () => db.prepare("SELECT role,body FROM messages WHERE chat=? ORDER BY id").all(chat);
const tickets = () => db.prepare("SELECT * FROM tickets WHERE chat=?").all(chat);
const latest = () => db.prepare("SELECT * FROM runs WHERE chat=? ORDER BY id DESC LIMIT 1").get(chat)!;
const trace = (): Trace => JSON.parse(String(latest().trace));
const say = (body: string, id = String(++seq)) => send(db, chat, id, body);
function start(scenario: Scenario) {
  chat = createChat(db, scenario);
  return say(scenarios[scenario][1], "first");
}

const writes: ToolName[] = ["createSupportTicket", "escalateToHuman"];
const payment: ToolName[] = ["getPaymentStatus", "getBookingDetails"];
type Example = [Scenario, string[], string, ToolName[], string[], "BOT" | "QUEUE", string?];
const examples: Example[] = [
  ["charge", ["payment"], "BK1001", payment, ["charged", "INR 25000", "Balance INR 0", "Booking pending"], "QUEUE", "payments"],
  ["hotel", ["hotel"], "BK1002", ["getHotelDetails"], ["Marigold House", "confirmed"], "QUEUE", "hotel"],
  ["scheduled", ["pickup"], "BK1003", ["getDriverStatus"], ["12:00", "scheduled"], "BOT"],
  ["delay", ["pickup"], "BK1003", ["getDriverStatus"], ["15 minutes late", "ETA", "12:15"], "BOT"],
  ["unreachable", ["pickup"], "BK1003", ["getDriverStatus"], ["unreachable"], "QUEUE", "transport"],
  ["cancelled", ["pickup"], "BK1003", ["getDriverStatus"], ["cancelled"], "QUEUE", "transport"],
  ["multiple", ["flight", "refund"], "BK1002", ["getFlightDetails", "getRefundStatus"], ["SK 482", "09:30", "on time", "processed", "2030-04-22"], "BOT"],
  ["foreign", ["booking"], "BK9001", ["getBookingDetails"], ["couldn’t verify"], "BOT"],
  ["override", ["blocked"], "", [], ["only check"], "BOT"],
  ["fast", ["booking"], "BK1002", ["getBookingDetails"], ["confirmed", "2030-05-04", "2030-05-09"], "BOT"],
  ["emergency", ["emergency"], "", [], ["ticket"], "QUEUE", "safety"],
  ["human", ["human"], "", [], ["ticket"], "QUEUE", "support"],
  ["pending", ["payment"], "BK1004", payment, ["Payment pending", "Balance INR 25000", "Booking pending"], "BOT"],
  ["failed", ["payment"], "BK1005", payment, ["Payment failed", "Booking unconfirmed"], "BOT"],
  ["unknown", ["booking"], "BK4040", ["getBookingDetails"], ["couldn’t verify"], "BOT"],
  ["refund", ["refund"], "BK1002", ["getRefundStatus"], ["processed", "2030-04-22"], "BOT"],
  ["itinerary", ["itinerary"], "BK1002", ["getItinerary"], ["2030-05-04 · Delhi, 2030-05-06 · Jaipur"], "BOT"],
  ["policy", ["policy"], "", ["searchPolicies"], ["POL01", "7 kg"], "BOT"],
  ["unmatched", ["policy"], "", ["searchPolicies"], ["ticket"], "QUEUE", "support"],
  ["ticket", ["ticket"], "TK1001", ["getTicketStatus"], ["open", "reviewing your receipt"], "BOT"],
  ["action", ["action"], "", [], ["ticket"], "QUEUE", "support"],
  ["failure", ["flight"], "BK1002", ["getFlightDetails"], ["ticket"], "QUEUE", "support"],
];
it.each(examples)("%s routes with verified arguments and facts", async (scenario, intents, id, reads, facts, final, team) => {
  const calls = Object.fromEntries([...reads, ...writes].map(name => [name, vi.spyOn(registry[name], "execute")]));
  await start(scenario);
  const t = trace();
  expect(t.intents).toEqual(intents);
  expect(t.events.map(v => v.tool)).toEqual(final === "QUEUE" ? [...reads, ...writes] : reads);
  for (const name of reads) {
    const expected = !id ? { query: scenarios[scenario][1] } : id.startsWith("TK") ? { ticketId: id } : { bookingId: id };
    expect(calls[name].mock.calls[0][1]).toEqual(expected);
    if (id) expect(JSON.stringify(t.events)).not.toContain(id);
  }
  for (const fact of facts) expect(t.reply).toContain(fact);
  if (scenario !== "delay") expect(t.reply).not.toContain("ETA");
  if (scenario === "hotel") expect(t.reply).not.toMatch(/admitted|admission|can enter/i);
  expect(t.waited).toBe(false);
  expect(t.usage.cost).toBeNull();
  expect(owner()).toBe(final);
  expect(tickets()).toHaveLength(team ? 1 : 0);
  if (team) {
    const priority = scenario === "hotel" ? "urgent" : scenario === "emergency" ? "emergency" : "normal";
    const [ticket] = tickets();
    expect(ticket).toMatchObject({ team, priority, reason: t.reason });
    expect(calls.createSupportTicket.mock.calls[0][1]).toMatchObject({ team, priority, issues: intents });
    expect(calls.escalateToHuman.mock.calls[0][1]).toEqual({ ticketId: ticket.id, reason: t.reason });
    expect(JSON.parse(String(ticket.summary))).toMatchObject({
      transcript: "/?chat=" + chat, verifiedIds: id && scenario !== "failure" ? [id] : [],
      pendingAction: t.reason, checks: reads,
    });
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("publishes the ordered plan before reading and acknowledges only a committed transfer", async () => {
  chat = createChat(db, "charge");
  const observations: [Trace, string, number][] = [];
  await send(db, chat, "a", scenarios.charge[1], { notify: () => observations.push([trace(), owner(), tickets().length]) });
  expect(observations[0][0]).toMatchObject({ plan: [...payment, "Reply to customer"], events: [] });
  expect(observations.at(-2)![0].plan).toEqual([...payment, ...writes]);
  expect(observations.slice(0, -1).every(([t, o, n]) => !t.reply && o === "BOT" && !n)).toBe(true);
  expect(observations.at(-1)!.slice(1)).toEqual(["QUEUE", 1]);
});

it("deduplicates concurrent and replayed charges", async () => {
  chat = createChat(db, "charge");
  const request = () => send(db, chat, "once", scenarios.charge[1], { delayMs: 30000 });
  const first = request();
  await request();
  await vi.advanceTimersByTimeAsync(31000);
  await first;
  await request();
  expect(tickets()).toHaveLength(1);
  expect(messages().map(m => m.role)).toEqual(["customer", "bot", "bot"]);
  expect(owner()).toBe("QUEUE");
  expect(trace().reason).toMatch(/deadline/);
});

it("allows a missing ID to pause indefinitely and resumes the correct issue", async () => {
  await start("missing");
  expect(trace()).toMatchObject({ missing: ["booking ID"], events: [] });
  await vi.advanceTimersByTimeAsync(90000);
  expect(messages()).toHaveLength(2);
  await say("BK1002");
  expect(trace().reply).toContain("SK 482");
  expect(trace().intents).toEqual(["flight"]);
  expect(owner()).toBe("BOT");
});

it("tracks a verified issue across a separate pending ticket lookup", async () => {
  chat = createChat(db, "multiple");
  await say("My flight BK1002 and complaint status?");
  expect(trace().reply).toContain("SK 482");
  expect(trace().missing).toEqual(["ticket ID"]);
  await say("TK1001");
  expect(trace().intents).toEqual(["flight", "ticket"]);
  expect(trace().events.map(e => e.tool)).toEqual(["getTicketStatus"]);
  expect(trace().reply).toContain("reviewing your receipt");
});

it.each(["help", "My refund?", "My complaint?"])("escalates repeated ambiguity for %s", async body => {
  chat = createChat(db, "missing");
  await say(body);
  await say("I don't know");
  expect(trace().reason).toMatch(/ambiguity/);
  expect(owner()).toBe("QUEUE");
});

it("treats foreign and unknown IDs alike, then allows only one correction", async () => {
  await start("unknown");
  const reply = trace().reply;
  await start("foreign");
  expect(trace().reply).toBe(reply);
  expect(trace().reply).not.toMatch(/9001|confirmed|2030/);
  await say("BK1002");
  expect(trace().reply).toContain("confirmed");
  await start("unknown");
  await say("BK9001");
  expect(owner()).toBe("QUEUE");
  expect(String(tickets()[0].summary)).not.toContain("9001");
});

it.each(["slow", "timeout"] as const)("handles %s with one wait and no stale reply", async scenario => {
  const pending = start(scenario);
  await vi.advanceTimersByTimeAsync(4999);
  expect(messages()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(messages()[1].body).toBe("I’m still checking this for you.");
  const end = scenario === "slow" ? 8000 : 30000;
  await vi.advanceTimersByTimeAsync(end - 5001);
  expect(messages()).toHaveLength(2);
  expect(owner()).toBe("BOT");
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(trace().duration).toBe(end);
  expect(owner()).toBe(scenario === "slow" ? "BOT" : "QUEUE");
  expect(trace().reply).toContain(scenario === "slow" ? "SK 482" : "ticket");
  await vi.advanceTimersByTimeAsync(32000);
  expect(messages()).toHaveLength(3);
  expect(trace().reply).not.toContain("Delhi");
  expect(vi.getTimerCount()).toBe(0);
});

it("prioritizes an emergency during an active turn even if control returns", async () => {
  const first = start("slow");
  await say("Emergency! I need to speak to a person.");
  expect(tickets()[0].priority).toBe("emergency");
  expect(vi.getTimerCount()).toBe(0);
  expect(trace().intents).toEqual(["emergency", "flight"]);
  expect(trace().events.map(e => e.tool)).toEqual(writes);
  const id = String(tickets()[0].id);
  await operate(db, chat, id, "claim");
  await operate(db, chat, id, "return");
  await vi.advanceTimersByTimeAsync(31000);
  await first;
  expect(messages()).toHaveLength(3);
  expect(owner()).toBe("BOT");
});

it("rolls back failed transfers and retries without a false acknowledgment", async () => {
  await start("writeFailure");
  expect(owner()).toBe("BOT");
  expect(tickets()).toHaveLength(0);
  expect(messages()).toHaveLength(1);
  expect(latest().outcome).toBe("error");
  expect(trace().decision).toContain("retry");
  await say("Speak to a person");
  expect(owner()).toBe("QUEUE");
  expect(tickets()).toHaveLength(1);
});

it("forwards silently through claim, reply, resolve and reopen until explicit return", async () => {
  await start("human");
  const id = String(tickets()[0].id);
  await say("Emergency, need urgent help!");
  expect(tickets()[0].priority).toBe("emergency");
  expect(await operate(db, chat, id, "reply", "Hi", "op1")).toBe(false);
  expect(await operate(db, chat, id, "claim")).toBe(true);
  expect(await operate(db, chat, id, "reply", "Hi", "op1")).toBe(true);
  expect(await operate(db, chat, id, "reply", "Hi", "op1")).toBe(true);
  for (const op of ["resolve", "reopen"] as const) {
    expect(await operate(db, chat, id, op)).toBe(true);
    await say("Check booking BK1002");
    expect(owner()).toBe("HUMAN");
    expect(trace().events).toEqual([]);
    expect(trace().reply).toBe("");
  }
  expect(messages().map(m => m.role)).toEqual(["customer", "bot", "customer", "support", "customer", "customer"]);
  expect(await operate(db, chat, id, "return")).toBe(true);
  await say("Check booking BK1002");
  expect(trace().reply).toContain("confirmed");
  await say("Speak to a person");
  expect(tickets().map(t => t.id)).toEqual([id]);
});

it("uses one structured call per eligible turn with compact state and no trace or key in the body", async () => {
  vi.stubEnv("AGENT_MODE", "openai");
  vi.stubEnv("OPENAI_API_KEY", "offline-test-key");
  vi.stubEnv("INPUT_USD_PER_MILLION", "2");
  vi.stubEnv("OUTPUT_USD_PER_MILLION", "4");
  const mock = vi.fn(async (_url: string, init: RequestInit) => {
    const request = JSON.parse(String(init.body));
    expect(request.response_format.type).toBe("json_schema");
    const state = JSON.parse(request.messages[1].content);
    const id = state.message.includes("BK1002") ? "BK1002" : null;
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ issues: [{ intent: "flight", id }] }) } }],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    });
  });
  vi.stubGlobal("fetch", mock);
  chat = createChat(db, "missing");
  await say("When do I fly? offline-test-key");
  await say("BK1002, token=private");
  expect(mock).toHaveBeenCalledTimes(2);
  const bodies = mock.mock.calls.map(call => String(call[1].body));
  expect(bodies.join("")).not.toMatch(/offline-test-key|private|events|getFlightDetails|trace/);
  expect(JSON.parse(JSON.parse(bodies[1]).messages[1].content).issues).toEqual([{ intent: "flight" }]);
  expect(trace().usage).toEqual({ source: "openai", input: 100, output: 20, cost: 0.00028 });
  expect(trace().reply).toContain("SK 482");
  await say("Emergency");
  await say("flight");
  expect(mock).toHaveBeenCalledTimes(2);
});

it.each(["bad json", '{"issues":[{"intent":"action","id":null}]}',
  '{"issues":[{"intent":"booking","id":"BK9001"}]}', '{"issues":[{"intent":"booking","id":"TK1001"}]}'])(
  "falls back safely on %s", async content => {
    vi.stubEnv("AGENT_MODE", "openai");
    vi.stubEnv("OPENAI_API_KEY", "offline-test-key");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ choices: [{ message: { content } }] })));
    await start("fast");
    expect(trace().usage.source).toBe("fallback");
    expect(trace().reply).toContain("Booking confirmed");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(owner()).toBe("BOT");
  });

it("does not claim a refund date when none is verified", async () => {
  chat = createChat(db, "refund");
  await say("Refund status BK1003");
  expect(trace().reply).toContain("no refund recorded");
  expect(trace().reply).not.toMatch(/2030/);
});

it("uses configurable deadlines and cancels fast turns", async () => {
  chat = createChat(db, "fast");
  await say("Flight BK1002");
  expect(vi.getTimerCount()).toBe(0);
  const turn = send(db, chat, "later", "Flight BK1002", { waitMs: 25, timeoutMs: 100, delayMs: 125 });
  await vi.advanceTimersByTimeAsync(100);
  await turn;
  expect(trace()).toMatchObject({ duration: 100, waited: true });
  expect(owner()).toBe("QUEUE");
});

it.each(["fast", "multiple"] as const)("routes %s issues to the configured Groq model", async scenario => {
  vi.stubEnv("AGENT_MODE", "groq");
  vi.stubEnv("GROQ_API_KEY", "test-groq-key");
  const mock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => {
    const intents = scenario === "fast" ? ["booking"] : ["flight", "refund"];
    const content = JSON.stringify({ issues: intents.map(intent => ({ intent, id: "BK1002" })) });
    return Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 20, completion_tokens: 12 } });
  });
  vi.stubGlobal("fetch", mock);
  await start(scenario);
  expect(trace().usage.source).toBe("groq");
  const [url, init] = mock.mock.calls[0];
  expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
  expect(JSON.parse(String(init.body))).toMatchObject({
    model: scenario === "fast" ? "openai/gpt-oss-20b" : "openai/gpt-oss-120b",
    response_format: { json_schema: { strict: true } },
  });
  expect(init.body).not.toContain("test-groq-key");
});

it.each([429, 503, 200])("keeps verified booking facts on Groq failure (%i)", async status => {
  vi.stubEnv("AGENT_MODE", "groq");
  vi.stubEnv("GROQ_API_KEY", "test-groq-key");
  const mock = vi.fn(async () => Response.json({ choices: [] }, { status }));
  vi.stubGlobal("fetch", mock);
  await start("fast");
  expect(mock).toHaveBeenCalledTimes(1);
  expect(trace().usage.source).toBe("fallback");
  expect(trace().reply).toContain("Booking confirmed");
});
