import type { DB } from "./db";
import { ids, missing, type Intent, type Issue } from "./routing";

export type TravelContext = { page: string; bookingId?: string; offerId?: string };
type Memory = { booking?: string; ticket?: string; intent?: Intent; next?: Partial<Record<Intent, string>> };

export function readMemory(db: DB, chat: string): Memory {
  const row = db.prepare("SELECT state FROM chat_memory WHERE chat=?").get(chat);
  return row ? JSON.parse(String(row.state)) : {};
}

// Persist references only. Current facts and ownership are read again for every turn.
export function remember(db: DB, chat: string, memory: Memory, issues: Issue[]) {
  for (const issue of issues) {
    if (!issue.facts?.length) continue;
    if (issue.intent === "trips") {
      memory.next = issue.next;
      memory.intent = undefined;
      memory.booking = issue.next?.booking;
    } else if (issue.id) {
      if (issue.intent === "ticket") memory.ticket = issue.id;
      else {
        if (memory.next?.[issue.intent] !== issue.id) memory.next = undefined;
        memory.booking = issue.id;
      }
      memory.intent = issue.intent;
    }
  }
  db.prepare("INSERT OR REPLACE INTO chat_memory(chat,state) VALUES(?,?)").run(chat, JSON.stringify(memory));
}

export function contextualize(issues: Issue[], message: string, memory: Memory, context?: TravelContext): Issue[] {
  if (ids(message).length || ["blocked", "human", "emergency", "action", "trips", "policy"].includes(issues[0].intent))
    return issues;
  if (context?.offerId && !context.bookingId && ["unknown", "stay", "flight", "pickup", "booking"].includes(issues[0].intent))
    return [{ intent: "offer", offerId: context.offerId }];

  return issues.map(issue => {
    let intent = issue.intent;
    if (intent === "unknown" && /\b(it|that|this|details|status|when|where|time|how much)\b/i.test(message)) {
      intent = memory.intent ?? "booking";
      if (context?.bookingId && context.bookingId !== memory.booking) intent = "booking";
      if (context?.page === "Payments" || /how much/i.test(message)) intent = "payment";
      if (context?.page === "My trips" && !context.bookingId && !memory.booking) intent = "trips";
    }
    const kind = missing({ intent });
    const id = kind === "ticket ID" ? memory.ticket :
      kind === "booking ID" ? context?.bookingId ?? (intent !== "booking" ? memory.next?.[intent] : undefined) ?? memory.booking : undefined;
    return { ...issue, intent, id };
  });
}
