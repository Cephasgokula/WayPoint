import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { products } from "../lib/catalog";
import { openDB } from "../lib/db";
import { scenarios } from "../lib/scenarios";
import { seedTravel } from "../lib/travel";
import { pool } from "../lib/postgres";
import { local } from "../lib/mail";
import { atomic } from "../lib/sql";
import { audit, saveBooking, saveProfile } from "../lib/records";

export function migrate() {
  return atomic(pool(), async db => {
    await db.query("SELECT pg_advisory_xact_lock(71102)");
    await db.query("CREATE TABLE IF NOT EXISTS migrations(version text PRIMARY KEY, applied timestamptz DEFAULT now())");
    for (const file of (await readdir("migrations")).sort()) {
      if (!file.endsWith(".sql")) continue;
      const added = await db.query("INSERT INTO migrations(version) VALUES($1) ON CONFLICT DO NOTHING", [file]);
      if (added.rowCount) await db.query(await readFile("migrations/" + file, "utf8"));
    }
    await db.query(`INSERT INTO inventory SELECT item->>'id',item FROM jsonb_array_elements($1) item
      ON CONFLICT(id) DO UPDATE SET details=excluded.details
      WHERE inventory.details IS DISTINCT FROM excluded.details`, [JSON.stringify(products)]);
  });
}

export function staff(actor: string, email: string, role: string, team = "support") {
  return atomic(pool(), async db => {
    const user = await db.query('SELECT id FROM "user" WHERE email=$1 AND "emailVerified" FOR UPDATE', [email]);
    if (!user.rowCount) throw new Error("Verified account required");
    const id = user.rows[0].id;
    if (role === "revoke") await db.query("DELETE FROM staff WHERE actor=$1", [id]);
    else await db.query(`INSERT INTO staff VALUES($1,$2,$3)
      ON CONFLICT(actor) DO UPDATE SET role=excluded.role,team=excluded.team`, [id, role, team]);
    await db.query("UPDATE chats SET owner='QUEUE' WHERE owner='HUMAN' AND id IN (SELECT chat FROM tickets WHERE assignee=$1)", [id]);
    await db.query("UPDATE tickets SET assignee=NULL WHERE assignee=$1", [id]);
    await audit(db, actor, "staff." + role + "." + team, id, randomUUID());
  });
}

function requireLocal() {
  if (!local()) throw new Error("Use only with a local test database");
}

export async function generate() {
  requireLocal();
  await pool().query(`INSERT INTO "user"(id,name,email)
    SELECT 'fixture-'||i,'Traveller '||i,'traveller-'||i||'@example.test' FROM generate_series(1,1000) i
    ON CONFLICT(id) DO NOTHING`);
}

const tables = {
  chats: "id,customer,scenario,owner,issues", chat_memory: "chat,state",
  messages: "id,chat,requestId,role,body,time", runs: "id,chat,requestId,started,outcome,trace",
  tickets: "id,chat,customer,status,publicUpdate,issues,priority,team,summary,reason,updated",
  checkouts: "customer,request,booking", policies: "id,keyword,policy",
};

export async function importDemo(path?: string) {
  requireLocal();
  const source = path ? new DatabaseSync(path, { readOnly: true }) : openDB();
  try {
    if (!path) {
      seedTravel(source);
      const insert = source.prepare("INSERT INTO chats(id,customer,scenario) VALUES(?,'C1001',?)");
      Object.keys(scenarios).forEach((name, i) =>
        insert.run("00000000-0000-4000-8000-" + String(i).padStart(12, "0"), name));
    }
    source.exec("BEGIN");
    return await atomic(pool(), async db => {
      // Only copy into an isolated test store. Never merge unrelated primary keys.
      const counts: Record<string, number> = {};
      for (const table of ["profiles", "bookings", ...Object.keys(tables)]) {
        const records = source.prepare("SELECT * FROM " + table + " ORDER BY rowid").all();
        counts[table] = records.length;
        for (const row of records) {
          if (table === "profiles") {
            const profile = JSON.parse(String(row.details));
            const id = String(row.id);
            await db.query(`INSERT INTO "user"(id,name,email) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING`,
              [id, profile.name, id.toLowerCase() + "@demo.invalid"]);
            await saveProfile(db, id, profile);
          } else if (table === "bookings") {
            await saveBooking(db, String(row.customer), JSON.parse(String(row.details)), String(row.id));
          } else {
            const columns = tables[table as keyof typeof tables];
            const keys = columns.split(",");
            const params = keys.map((_, i) => "$" + (i + 1));
            await db.query(`INSERT INTO ${table}(${columns}) VALUES(${params}) ON CONFLICT DO NOTHING`, keys.map(k => row[k]));
          }
        }
        const actual = await db.query("SELECT count(*) FROM " + table);
        if (Number(actual.rows[0].count) !== records.length) throw new Error("Count mismatch in " + table);
      }
      for (const table of ["messages", "runs"])
        await db.query(`SELECT setval('${table}_id_seq',COALESCE(max(id),0)+1,false) FROM ${table}`);
      return counts;
    });
  } finally { source.close(); }
}
