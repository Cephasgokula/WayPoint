import type { DB, Chat } from "./db";
import type { Pool } from "pg";
import { chatTransaction, one, rows, type Store } from "./sql";
import { audit } from "./records";

export async function addMessage(db: Store, chat: string, role: "customer" | "bot" | "support", body: string, requestId?: string) {
  await rows(db, "INSERT INTO messages(chat,requestId,role,body,time) VALUES(?,?,?,?,?)", chat, requestId ?? null, role, body, Date.now());
}

export const operations = ["claim", "reply", "resolve", "reopen", "return"] as const;
export type Operation = typeof operations[number];

export function operate(store: DB | Pool, chatId: string, ticketId: string, operation: Operation, body = "", requestId = "", staff?: { id: string; correlation: string }) {
  return chatTransaction(store, chatId, async db => {
    const chat = await one(db, "SELECT * FROM chats WHERE id=?", chatId) as Chat;
    const ticket = await one(db, "SELECT status FROM tickets WHERE id=? AND rowid=(SELECT max(rowid) FROM tickets WHERE chat=?)", ticketId, chatId);
    if (!chat || !ticket || chat.owner === "BOT") return false;
    if (!("prepare" in db)) {
      if (!staff) return false;
      const access = await one(db, `SELECT t.assignee FROM tickets t JOIN staff s ON s.actor=?
        WHERE t.id=? AND (s.role='admin' OR t.team=s.team) FOR SHARE OF s`, staff.id, ticketId);
      if (!access || (access.assignee && access.assignee !== staff.id)) return false;
    }
    const open = ticket.status === "open";
    let owner: "BOT" | "QUEUE" | "HUMAN" = chat.owner;
    let update: string | undefined;
    let status = String(ticket.status);
    switch (operation) {
      case "claim":
        if (!open || owner !== "QUEUE") return false;
        owner = "HUMAN";
        update = "A specialist has joined the chat.";
        break;
      case "reply":
        if (!open || owner !== "HUMAN" || !body.trim() || !requestId) return false;
        if (await one(db, "SELECT 1 FROM messages WHERE chat=? AND requestId=?", chatId, requestId)) return true;
        await addMessage(db, chatId, "support", body.trim(), requestId);
        update = body.trim();
        break;
      case "resolve":
        if (!open || owner !== "HUMAN") return false;
        status = "resolved";
        update = "Support marked this issue resolved.";
        break;
      case "reopen":
        if (open || owner !== "HUMAN") return false;
        status = "open";
        update = "Support reopened this issue.";
        break;
      case "return":
        if (owner !== "HUMAN") return false;
        owner = "BOT";
        break;
    }
    if (!("prepare" in db) && staff) {
      if (operation === "claim" || operation === "return")
        await rows(db, "UPDATE tickets SET assignee=? WHERE id=?", operation === "claim" ? staff.id : null, ticketId);
      await audit(db, staff.id, operation, ticketId, staff.correlation);
    }
    await rows(db, "UPDATE chats SET owner=? WHERE id=?", owner, chatId);
    await rows(db, "UPDATE tickets SET status=?,publicUpdate=COALESCE(?,publicUpdate),updated=? WHERE id=?", status, update ?? null, Date.now(), ticketId);
    return true;
  });
}
