import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import type { Scenario } from "./scenarios";

export type DB = DatabaseSync;
export type Chat = {
  id: string;
  customer: string;
  scenario: Scenario;
  owner: "BOT" | "QUEUE" | "HUMAN";
  issues: string;
};

export function transaction<T>(db: DB, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getChat(db: DB, id: string) {
  return db.prepare("SELECT * FROM chats WHERE id=?").get(id) as Chat | undefined;
}

export function createChat(db: DB, scenario: Scenario) {
  const id = randomUUID();
  db.prepare("INSERT INTO chats(id,customer,scenario) VALUES(?, 'C1001', ?)").run(id, scenario);
  return id;
}

export function openDB(path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS chats(
      id TEXT PRIMARY KEY, customer TEXT NOT NULL, scenario TEXT NOT NULL,
      owner TEXT NOT NULL DEFAULT 'BOT' CHECK(owner IN('BOT','QUEUE','HUMAN')),
      issues TEXT NOT NULL DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS chat_memory(
      chat TEXT PRIMARY KEY REFERENCES chats(id), state TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages(
      id INTEGER PRIMARY KEY, chat TEXT REFERENCES chats(id), requestId TEXT,
      role TEXT NOT NULL, body TEXT NOT NULL, time INTEGER NOT NULL, UNIQUE(chat,requestId)
    );
    CREATE TABLE IF NOT EXISTS runs(
      id INTEGER PRIMARY KEY, chat TEXT REFERENCES chats(id), requestId TEXT NOT NULL,
      started INTEGER NOT NULL, outcome TEXT NOT NULL, trace TEXT NOT NULL, UNIQUE(chat,requestId)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS active_run ON runs(chat) WHERE outcome='running';
    CREATE TABLE IF NOT EXISTS tickets(
      id TEXT PRIMARY KEY, chat TEXT REFERENCES chats(id), customer TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open', publicUpdate TEXT NOT NULL, issues TEXT NOT NULL,
      priority TEXT NOT NULL, team TEXT NOT NULL, summary TEXT NOT NULL, reason TEXT, updated INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS open_ticket ON tickets(chat) WHERE status='open';
    CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, customer TEXT NOT NULL, details TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS policies(id TEXT PRIMARY KEY, keyword TEXT NOT NULL, policy TEXT NOT NULL);
    INSERT OR IGNORE INTO policies VALUES
      ('POL01','baggage','One cabin bag up to 7 kg is included.'),
      ('POL02','refund','Approved refunds typically take 5–7 business days.'),
      ('POL03','cancellation','Cancellation fees depend on the fare and departure date.'),
      ('POL04','check-in','Hotel check-in starts at 14:00 local time.');
    INSERT OR IGNORE INTO tickets VALUES
      ('TK1001',NULL,'C1001','open','A specialist is reviewing your receipt.','[]','normal','support','{}',NULL,0),
      ('TK9001',NULL,'C9001','open','Private update','[]','normal','support','{}',NULL,0);
  `);
  const seed = db.prepare("INSERT OR IGNORE INTO bookings VALUES(?,?,?)");
  for (const [id, payment, status] of [
    ["BK1001", "charged", "pending"], ["BK1002", "charged", "confirmed"],
    ["BK1003", "charged", "confirmed"], ["BK1004", "pending", "pending"],
    ["BK1005", "failed", "unconfirmed"], ["BK9001", "charged", "confirmed"],
  ]) {
    const details = {
      booking: { status, start: "2030-05-04", end: "2030-05-09" },
      payment: { status: payment, amount: 25000, currency: "INR", balance: payment === "charged" ? 0 : 25000 },
      refund: id === "BK1002" ? { state: "processed", date: "2030-04-22" } : { state: "no refund recorded" },
      hotel: { property: "Marigold House", confirmation: status },
      flight: { number: "SK 482", departure: "2030-05-04T09:30:00+05:30", status: "on time" },
      driver: { scheduled: "2030-05-04T12:00:00+05:30", state: "scheduled" },
      itinerary: { stops: [{ date: "2030-05-04", place: "Delhi" }, { date: "2030-05-06", place: "Jaipur" }] },
    };
    seed.run(id, id === "BK9001" ? "C9001" : "C1001", JSON.stringify(details));
  }
  return db;
}
