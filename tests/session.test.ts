import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { send } from "../lib/agent";
import { createChat, openDB } from "../lib/db";
import { operate } from "../lib/operator";
import { snapshot } from "../lib/session";
import { scenarios } from "../lib/scenarios";

it("restores chat, run, owner, operator replies and open tickets from disk", async () => {
  const dir = mkdtempSync(join(tmpdir(), "travel-test-"));
  const path = join(dir, "test.sqlite");
  let db = openDB(path);
  try {
    const id = createChat(db, "charge");
    await send(db, id, "request", scenarios.charge[1]);
    const ticket = snapshot(db, id).tickets[0].id;
    await operate(db, id, ticket, "claim");
    await operate(db, id, ticket, "reply", "I'll look into it.", "op");
    const before = snapshot(db, id);
    db.close();
    db = openDB(path);
    expect(snapshot(db, id)).toEqual(before);
    await send(db, id, "request", scenarios.charge[1]);
    expect(snapshot(db, id)).toEqual(before);
    expect(before.chat.owner).toBe("HUMAN");
    expect(before.runs[0].trace.events).toHaveLength(4);
    expect(before.messages.at(-1)?.body).toBe("I'll look into it.");
    const other = createChat(db, "fast");
    expect(snapshot(db, other)).toMatchObject({ messages: [], tickets: [{ id: ticket, status: "open" }] });
    expect(await operate(db, other, ticket, "resolve")).toBe(false);
    await operate(db, id, ticket, "resolve");
    await send(db, id, "request2", "Check my booking BK1002");
    expect(snapshot(db, id).messages.at(-1)?.role).toBe("customer");
    expect(await operate(db, id, ticket, "reopen")).toBe(true);
  } finally {
    db.close();
    rmSync(dir, { recursive: true });
  }
});

it("orders emergency and urgent tickets first and isolates another session", async () => {
  const db = openDB();
  try {
    const ids = [];
    for (const scenario of ["hotel", "emergency", "human", "charge"] as const) {
      const id = createChat(db, scenario);
      ids.push(id);
      await send(db, id, "same-id", scenarios[scenario][1]);
    }
    const [hotel, emergency, human, payment] = ids;
    const queue = () => snapshot(db, human).tickets;
    expect(queue().map(t => t.priority)).toEqual(["emergency", "urgent", "normal", "normal"]);
    expect(queue()[0].chat).toBe(emergency);
    expect(queue()[1].chat).toBe(hotel);
    db.prepare("UPDATE chats SET customer='C9001' WHERE id=?").run(payment);
    expect(queue()).toHaveLength(3);
    expect(() => snapshot(db, payment)).toThrow("Unknown chat");
    await send(db, human, "urgent", "This is urgent!");
    expect(queue().find(t => t.chat === human)?.priority).toBe("urgent");
  } finally { db.close(); }
});
