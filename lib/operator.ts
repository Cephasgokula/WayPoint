import { type DB, getChat, transaction } from "./db";

export function addMessage(db: DB, chat: string, role: "customer" | "bot" | "support", body: string, requestId?: string) {
  db.prepare("INSERT INTO messages(chat,requestId,role,body,time) VALUES(?,?,?,?,?)")
    .run(chat, requestId ?? null, role, body, Date.now());
}

export const operations = ["claim", "reply", "resolve", "reopen", "return"] as const;
export type Operation = typeof operations[number];

export function operate(db: DB, chatId: string, ticketId: string, operation: Operation, body = "", requestId = "") {
  return transaction(db, () => {
    const chat = getChat(db, chatId);
    const ticket = db.prepare("SELECT status FROM tickets WHERE id=? AND rowid=(SELECT max(rowid) FROM tickets WHERE chat=?)").get(ticketId, chatId);
    if (!chat || !ticket || chat.owner === "BOT") return false;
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
        if (db.prepare("SELECT 1 FROM messages WHERE chat=? AND requestId=?").get(chatId, requestId)) return true;
        addMessage(db, chatId, "support", body.trim(), requestId);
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
    db.prepare("UPDATE chats SET owner=? WHERE id=?").run(owner, chatId);
    db.prepare("UPDATE tickets SET status=?,publicUpdate=COALESCE(?,publicUpdate),updated=? WHERE id=?")
      .run(status, update ?? null, Date.now(), ticketId);
    return true;
  });
}
