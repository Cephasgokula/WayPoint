import { z } from "zod";
import { cities, products, quote, serves, today, type Product, type Profile, type Trip } from "./catalog";
import { transaction, type DB } from "./db";

const customer = "C1001";
const name = z.string().trim().min(1).max(80);
const profileSchema = z.strictObject({
  name, email: z.email().max(254), phone: z.string().trim().regex(/^\+?[\d ()-]{7,22}$/),
  travellers: z.array(name).max(12),
});
const payment = z.enum(["charged", "pending", "failed"]);
const checkout = z.strictObject({
  action: z.literal("book"), productId: z.string().max(12), requestId: z.uuid(),
  from: z.string().trim().max(100), city: z.enum(cities), date: z.iso.date(),
  end: z.union([z.iso.date(), z.literal("")]), people: z.int().min(1).max(9),
  traveller: name, deluxe: z.boolean(), payment,
});
export const travelAction = z.discriminatedUnion("action", [
  checkout,
  z.strictObject({ action: z.literal("profile"), profile: profileSchema }),
  z.strictObject({ action: z.literal("status"), id: z.string().regex(/^BK\d{4,12}$/),
    payment: z.enum(["charged", "pending", "failed", "refunded"]) }),
]);
type Checkout = z.infer<typeof checkout>;
export type Action = z.infer<typeof travelAction>;


// The support tools read these same fields. Only include services actually purchased.
function detailsFor(item: Product, input: Checkout) {
  const { from, city, date, traveller, people, deluxe } = input;
  const end = item.kind === "hotel" ? input.end : date;
  const amount = quote(item, people, date, end, deluxe);
  const status = input.payment === "charged" ? "confirmed" : input.payment === "pending" ? "pending" : "unconfirmed";
  const timestamp = date + "T" + item.time + ":00+05:30";
  const room = item.kind === "hotel" ? (deluxe ? " · Deluxe" : " · Standard") : "";
  const stops = [{ date, place: city }];
  if (from && from !== city && item.kind !== "hotel") stops.unshift({ date, place: from });
  return {
    meta: { productId: item.id, kind: item.kind, name: item.name + room, from, city, people, traveller, time: item.time },
    booking: { status, start: date, end },
    payment: { status: input.payment, amount, currency: "INR", balance: status === "confirmed" ? 0 : amount },
    refund: { state: "no refund recorded" } as { state: string; date?: string },
    itinerary: { stops },
    flight: item.kind === "flight" ? { number: item.name.split(" · ")[1], departure: timestamp, status: "on time" } : undefined,
    hotel: item.kind === "hotel" ? { property: item.name, confirmation: status } : undefined,
    driver: item.kind === "cab" ? { scheduled: timestamp, state: status === "confirmed" ? "scheduled" : status } : undefined,
  };
}
export type Details = ReturnType<typeof detailsFor>;

const names = ["Aarav Sharma", "Riya Rao", "Tara Singh", "Rohan Das", "Nidhi Dev",
  "Sam Roy", "Maya Jain", "Vir Shah", "Reva Sen", "Kavi Raj"];

export function seedTravel(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, details TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS checkouts(
      customer TEXT NOT NULL, request TEXT NOT NULL, booking TEXT REFERENCES bookings(id),
      PRIMARY KEY(customer, request)
    );
  `);
  if (db.prepare("SELECT 1 FROM profiles WHERE id=?").get(customer)) return;
  transaction(db, () => {
    const profile = db.prepare("INSERT OR IGNORE INTO profiles VALUES(?,?)");
    const booking = db.prepare("INSERT OR IGNORE INTO bookings VALUES(?,?,?)");
    const owners = names.map((name, i) => {
      const id = i === 9 ? "C9001" : "C" + (1001 + i);
      const data: Profile = { name, email: name.toLowerCase().replace(" ", ".") + "@example.test",
        phone: "+91 00000 0000" + i, travellers: i ? [] : ["Anika Sharma"] };
      profile.run(id, JSON.stringify(data));
      return id;
    });
    // Keep the six support fixtures, including the foreign booking, untouched.
    for (let i = 0; i < 44; i++) {
      const owner = i < 2 ? 0 : 1 + i % 9;
      const item = products[(i * 43) % products.length];
      const city = item.city || cities[1 + i % (cities.length - 1)];
      const date = i < 2 ? "2025-01-12" : "2030-06-08";
      const record = detailsFor(item, {
        action: "book", productId: item.id, requestId: "", traveller: names[owner], people: 1,
        city, from: item.kind === "hotel" ? "" : item.kind === "cab" ? city + " airport" : city === "Delhi" ? "Mumbai" : "Delhi", date,
        end: i < 2 ? "2025-01-16" : "2030-06-12", deluxe: false, payment: "charged",
      });
      if (i === 0) record.booking.status = "completed";
      if (i === 1) {
        record.booking.status = "cancelled";
        if (record.hotel) record.hotel.confirmation = "cancelled";
        record.refund = { state: "processed", date: "2025-01-15" };
      }
      booking.run("BK" + (2001 + i), owners[owner], JSON.stringify(record));
    }
  });
}

export function trips(db: DB, owner: string | null = customer): Trip[] {
  const rows = db.prepare("SELECT id,details FROM bookings WHERE (? IS NULL OR customer=?) ORDER BY rowid DESC")
    .all(owner, owner);
  return mapTrips(rows);
}

export function mapTrips(rows: Record<string, unknown>[]): Trip[] {
  return rows.map(row => {
    const d: Details = JSON.parse(String(row.details));
    const id = String(row.id);
    const legacyCab = id === "BK1003";
    const meta = d.meta ?? {
      productId: "", kind: legacyCab ? "cab" : "flight", name: legacyCab ? "Airport pickup" : "Skyline · SK 482",
      from: "Delhi", city: "Jaipur", people: 1, traveller: id === "BK9001" ? names[9] : names[0],
      time: legacyCab ? "12:00" : "09:30",
    };
    return {
      ...meta, id, date: d.booking.start, end: d.booking.end, amount: d.payment.amount,
      status: d.booking.status, refund: d.refund.state,
      payment: d.booking.status === "cancelled" && d.refund.state === "processed" ? "refunded" : d.payment.status,
    };
  });
}

export function travelData(db: DB, admin = false) {
  const row = db.prepare("SELECT details FROM profiles WHERE id=?").get(customer)!;
  return { profile: JSON.parse(String(row.details)) as Profile, trips: trips(db, customer), adminTrips: admin ? trips(db, null) : [] };
}

function changeStatus(db: DB, input: Extract<Action, { action: "status" }>) {
  const row = db.prepare("SELECT details FROM bookings WHERE id=?").get(input.id);
  if (!row) return;
  const d: Details = JSON.parse(String(row.details));
  const refunded = input.payment === "refunded";
  const status = refunded ? "cancelled" : input.payment === "charged" ? "confirmed" :
    input.payment === "pending" ? "pending" : "unconfirmed";
  d.booking.status = status;
  // The original charge and the subsequent refund are separate records for the support tools.
  d.payment.status = input.payment === "refunded" ? "charged" : input.payment;
  d.payment.balance = d.payment.status === "charged" ? 0 : d.payment.amount;
  d.refund = refunded ? { state: "processed", date: today() } : { state: "no refund recorded" };
  if (d.hotel) d.hotel.confirmation = status;
  if (d.driver) d.driver.state = status === "confirmed" ? "scheduled" : status;
  if (d.flight) d.flight.status = refunded ? "cancelled" : "on time";
  db.prepare("UPDATE bookings SET details=? WHERE id=?").run(JSON.stringify(d), input.id);
  return { ok: true };
}

export function applyAction(db: DB, input: Action) {
  return transaction(db, () => {
    if (input.action === "status") return changeStatus(db, input);
    if (input.action === "profile") {
      db.prepare("UPDATE profiles SET details=? WHERE id=?").run(JSON.stringify(input.profile), customer);
      return { ok: true };
    }
    const previous = db.prepare("SELECT booking FROM checkouts WHERE customer=? AND request=?").get(customer, input.requestId);
    if (previous) return { id: String(previous.booking) };
    const details = checkoutDetails(input);
    if (!details) return;
    const id = "BK" + (1 + Number(db.prepare("SELECT max(CAST(substr(id,3) AS INTEGER)) AS n FROM bookings").get()!.n));
    db.prepare("INSERT INTO bookings VALUES(?,?,?)").run(id, customer, JSON.stringify(details));
    db.prepare("INSERT INTO checkouts VALUES(?,?,?)").run(customer, input.requestId, id);
    return { id };
  });
}

export function checkoutDetails(input: Checkout) {
  const item = products.find(p => p.id === input.productId);
  if (!item || !serves(item, input.city) || input.date < today() || (item.kind !== "flight" && input.people > 4)) return;
  if (item.kind === "hotel" && input.end <= input.date) return;
  if (item.kind === "flight" && (!cities.includes(input.from) || input.city === input.from)) return;
  if (item.kind === "cab" && input.from !== input.city + " airport") return;
  return detailsFor(item, input);
}
