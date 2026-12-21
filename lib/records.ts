import type { Pool, PoolClient } from "pg";
import type { Profile } from "./catalog";
import { type Action, type Details, checkoutDetails, mapTrips } from "./travel";
import { atomic, rows, type Store } from "./sql";
import { pool } from "./postgres";

export async function audit(db: Pool | PoolClient, actor: string, action: string, target: string, correlation: string, outcome = "ok") {
  await db.query("INSERT INTO audit(actor,action,target,correlation,outcome) VALUES($1,$2,$3,$4,$5)",
    [actor, action, target, correlation, outcome]);
}

export async function saveProfile(db: PoolClient, id: string, profile: Profile) {
  await db.query(`INSERT INTO profiles VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE
    SET name=excluded.name,email=excluded.email,phone=excluded.phone`, [id, profile.name, profile.email, profile.phone]);
  await db.query("DELETE FROM travellers WHERE customer=$1", [id]);
  await db.query("INSERT INTO travellers SELECT $1,ordinality,name FROM unnest($2::text[]) WITH ORDINALITY AS t(name)",
    [id, profile.travellers]);
}

export async function saveBooking(db: PoolClient, customer: string, details: Details, id?: string) {
  const { payment, refund, ...record } = details;
  const result = await db.query(`INSERT INTO bookings(id,customer,product,details)
    VALUES(COALESCE($1,'BK'||nextval('booking_number')),$2,$3,$4) ON CONFLICT(id) DO NOTHING RETURNING id`,
    [id, customer, details.meta?.productId, record]);
  const booking = result.rows[0]?.id;
  if (!booking) return;
  await db.query("INSERT INTO payments VALUES($1,$2,$3,$4,$5)",
    [booking, payment.amount, payment.currency, payment.status, payment.balance]);
  await db.query("INSERT INTO refunds VALUES($1,$2,$3)", [booking, refund.state, refund.date]);
  return booking as string;
}

export async function listTrips(db: Store, customer: string) {
  const sql = "prepare" in db ? "SELECT id,details FROM bookings WHERE customer=? ORDER BY rowid DESC" :
    "SELECT id,details FROM booking_records WHERE customer=? ORDER BY seq DESC";
  return mapTrips(await rows(db, sql, customer));
}

export async function customerData(id: string) {
  const [account, trips] = await Promise.all([
    pool().query(`SELECT COALESCE(p.name,u.name) name,COALESCE(p.email,u.email) email,
      COALESCE(p.phone,'') phone,ARRAY(SELECT name FROM travellers WHERE customer=u.id ORDER BY position) travellers
      FROM "user" u LEFT JOIN profiles p ON p.id=u.id WHERE u.id=$1`, [id]), listTrips(pool(), id)
  ]);
  return { profile: account.rows[0], trips, adminTrips: [] };
}

export function changeTravel(customer: string, input: Exclude<Action, { action: "status" }>, correlation: string) {
  return atomic(pool(), async db => {
    await db.query('SELECT id FROM "user" WHERE id=$1 FOR UPDATE', [customer]);
    if (input.action === "profile") {
      await saveProfile(db, customer, input.profile);
      await audit(db, customer, "profile", customer, correlation);
      return { ok: true };
    }
    const prior = await db.query("SELECT booking FROM checkouts WHERE customer=$1 AND request=$2", [customer, input.requestId]);
    if (prior.rowCount) return { id: prior.rows[0].booking };
    const details = checkoutDetails(input);
    if (!details) return;
    const id = await saveBooking(db, customer, details);
    if (!id) throw new Error("Booking conflict");
    await db.query("INSERT INTO checkouts VALUES($1,$2,$3)", [customer, input.requestId, id]);
    await audit(db, customer, "book", id, correlation);
    return { id };
  });
}
