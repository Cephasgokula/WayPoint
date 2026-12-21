import { pool } from "./postgres";
import type { Actor } from "./auth";
import { fail } from "./http";

export async function ownsChat(actor: Actor, chat: string) {
  return !!(await pool().query("SELECT 1 FROM chats WHERE id=$1 AND customer=$2", [chat, actor.id])).rowCount;
}

async function conversation(chat: string, customer: string) {
  const result = await pool().query(`SELECT id,owner,scenario,
    (SELECT outcome FROM runs WHERE chat=c.id ORDER BY id DESC LIMIT 1) outcome,
    (SELECT json_agg(json_build_object('id',id,'role',role,'body',body,'time',time) ORDER BY id)
     FROM messages WHERE chat=c.id) messages FROM chats c WHERE id=$1 AND customer=$2`, [chat, customer]);
  const row = result.rows[0];
  if (!row) return;
  return { chat: { id: chat, scenario: row.scenario, owner: row.owner }, messages: row.messages ?? [],
    pending: row.outcome === "running", error: row.outcome === "error" };
}

async function queue(actor: Actor) {
  const result = await pool().query(`SELECT t.id,t.chat,t.status,t.priority,t.team,t.issues::json,t.summary::json,
    t.reason,c.owner,COALESCE((SELECT json_agg(json_build_object('id',id,'role',role,'body',body,'time',time)
      ORDER BY id) FROM messages WHERE chat=c.id),'[]') messages
    FROM tickets t JOIN chats c ON c.id=t.chat JOIN staff s ON s.actor=$1
    WHERE c.owner<>'BOT' AND (s.role='admin' OR s.team=t.team) AND (assignee IS NULL OR assignee=$1)
      AND t.rowid=(SELECT max(rowid) FROM tickets WHERE chat=t.chat)
    ORDER BY t.status='open' DESC,t.priority='emergency' DESC,t.priority='urgent' DESC,t.updated DESC`, [actor.id]);
  return { tickets: result.rows };
}

const listeners = new Map<string, Set<() => void>>();
export function notify(chat: string) {
  for (const key of [chat, "queue"]) listeners.get(key)?.forEach(push => push());
}

export async function stream(request: Request, actor: Actor, chat: string) {
  if (chat === "queue" && actor.role === "customer") return fail(403);
  const read = () => actor.backend
    ? actor.backend.read(chat === "queue" ? "queue" : "chats/" + chat)
    : chat === "queue" ? queue(actor) : conversation(chat, actor.id);
  const first = await read();
  if (!first) return fail(404);
  const subscribers = listeners.get(chat) ?? new Set();
  listeners.set(chat, subscribers);
  const encoder = new TextEncoder();
  let cleanup: (cancelled?: boolean) => void;
  return new Response(new ReadableStream({
    start(controller) {
      let closed = false, busy = false, dirty = false;
      const write = (data: unknown) => controller.enqueue(encoder.encode("data: " + JSON.stringify(data) + "\n\n"));
      async function refresh(update = true) {
        dirty ||= update;
        if (busy || closed) return;
        busy = true;
        try {
          const valid = await pool().query(`SELECT 1 FROM session s JOIN "user" u ON u.id=s."userId" LEFT JOIN staff a ON a.actor=s."userId"
            WHERE u."emailVerified" AND s.id=$1 AND s."userId"=$2 AND s."expiresAt">now()
              AND COALESCE(a.role,'customer')=$3 AND a.team IS NOT DISTINCT FROM $4`,
            [actor.session, actor.id, actor.role, actor.team]);
          if (!valid.rowCount) return cleanup();
          if (dirty) {
            dirty = false;
            const data = await read();
            if (!data) return cleanup();
            if (!closed) write(data);
          }
        } catch { cleanup(); }
        finally {
          busy = false;
          if (dirty && !closed) void refresh();
        }
      }
      let ticks = 0;
      const timer = setInterval(() => refresh(++ticks % 15 === 0), 1000);
      const abort = () => cleanup();
      cleanup = cancelled => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        subscribers.delete(refresh);
        if (!subscribers.size) listeners.delete(chat);
        request.signal.removeEventListener("abort", abort);
        if (!cancelled) controller.close();
      };
      subscribers.add(refresh);
      request.signal.addEventListener("abort", abort, { once: true });
      if (request.signal.aborted) cleanup();
      else write(first);
    },
    cancel() { cleanup(true); },
  }), { headers: { "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" } });
}
