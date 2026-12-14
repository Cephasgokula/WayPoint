import { type Chat, type DB, getChat } from "./db";
import type { Run } from "./agent";
import type { Handoff } from "./tools";

export type Message = { id: number; role: "customer" | "bot" | "support"; body: string; time: number };
export type Ticket = Omit<Handoff, "summary"> & {
  id: string; chat: string; status: "open" | "resolved"; owner: Chat["owner"];
  reason: string; summary: Handoff["summary"] & { transcript: string }; messages: Message[];
};
export type Snapshot = {
  chat: Pick<Chat, "id" | "owner" | "scenario">;
  chats: { id: string; preview: string }[];
  messages: Message[]; runs: Run[]; tickets: Ticket[]; mode: "offline" | "openai";
};

// This local simulator has one fixed customer. No API accepts a customer ID.
export function sessionChat(db: DB, id: string) {
  const chat = getChat(db, id);
  if (!chat || chat.customer !== "C1001") throw new Error("Unknown chat");
  return chat;
}

export type CustomerSnapshot = Pick<Snapshot, "chat" | "messages"> & { pending: boolean; error: boolean };

export function customerSnapshot(db: DB, chatId: string): CustomerSnapshot {
  const { id, owner, scenario } = sessionChat(db, chatId);
  const messages = db.prepare("SELECT id,role,body,time FROM messages WHERE chat=? ORDER BY id").all(id) as Message[];
  const outcome = db.prepare("SELECT outcome FROM runs WHERE chat=? ORDER BY id DESC LIMIT 1").get(id)?.outcome;
  return { chat: { id, owner, scenario }, messages, pending: outcome === "running", error: outcome === "error" };
}

export function snapshot(db: DB, chatId: string): Snapshot {
  const { id, owner, scenario, customer } = sessionChat(db, chatId);
  const history = db.prepare(`SELECT m.id,role,body,time FROM messages m JOIN chats c ON c.id=m.chat
    WHERE m.chat=? AND c.customer=? ORDER BY m.id`);
  const messages = (chat: string) => history.all(chat, customer) as Message[];
  const runs = db.prepare("SELECT id,started,outcome,trace FROM runs WHERE chat=? ORDER BY id DESC")
    .all(id).map(row => ({ ...row, trace: JSON.parse(String(row.trace)) })) as Run[];
  const tickets = db.prepare(`SELECT t.id,t.chat,t.status,t.priority,t.team,t.issues,t.summary,t.reason,c.owner
    FROM tickets t JOIN chats c ON c.id=t.chat WHERE t.customer=? AND c.customer=?
    ORDER BY t.status='open' DESC, priority='emergency' DESC, priority='urgent' DESC, t.updated DESC, t.rowid DESC`)
    .all(customer, customer).map(t => ({ ...t, issues: JSON.parse(String(t.issues)), summary: JSON.parse(String(t.summary)),
      messages: messages(String(t.chat)) })) as Ticket[];
  const chats = db.prepare(`SELECT c.id, substr(m.body,1,80) AS preview FROM chats c JOIN messages m
    ON m.id=(SELECT MAX(id) FROM messages WHERE chat=c.id AND role='customer')
    WHERE c.customer=? ORDER BY m.id DESC`).all(customer) as Snapshot["chats"];
  return { chat: { id, owner, scenario }, messages: messages(id), runs, tickets, chats,
    mode: process.env.AGENT_MODE === "openai" && process.env.OPENAI_API_KEY ? "openai" : "offline" };
}
