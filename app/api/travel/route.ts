import { travelApi } from "../../../lib/travel-api";
import { demo, pool } from "../../../lib/postgres";
import { authorized, fail, limited } from "../../../lib/http";
import { changeTravel, customerData } from "../../../lib/records";
import { bookingId } from "../../../lib/tools";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { openDB, type DB } from "../../../lib/db";
import { applyAction, seedTravel, travelAction, travelData } from "../../../lib/travel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const shared = globalThis as typeof globalThis & { travelStore?: DB };
function store() {
  if (!shared.travelStore) {
    const path = resolve(/*turbopackIgnore: true*/ process.env.DEMO_DB || "data/travel.sqlite");
    mkdirSync(dirname(path), { recursive: true });
    const db = openDB(path);
    seedTravel(db);
    shared.travelStore = db;
  }
  return shared.travelStore;
}

export function GET(request: Request) {
  const admin = new URL(request.url).searchParams.get("admin") === "1";
  if (!demo()) return authorized(request, "travel.read", async (actor, correlation) => {
    if (admin) return fail(403);
    const receipt = new URL(request.url).searchParams.get("receipt");
    if (receipt !== null) {
      if (!bookingId.safeParse(receipt).success) return fail(400);
      if (actor.backend) return travelApi(actor.backend, correlation, "/receipts/" + receipt);
      const result = await pool().query(`SELECT p.amount,p.currency,p.status FROM payments p JOIN bookings b
        ON p.booking=b.id WHERE b.customer=$1 AND b.id=$2`, [actor.id, receipt]);
      if (!result.rowCount) return fail(404);
      const { amount, currency, status } = result.rows[0];
      return new Response(`WayPoint simulated receipt\n${receipt}\n${currency} ${amount}\n${status}\n`, {
        headers: { "Content-Type": "text/plain", "Content-Disposition": `attachment; filename="${receipt}.txt"` },
      });
    }
    if (actor.backend) return travelApi(actor.backend, correlation);
    return Response.json(await customerData(actor.id));
  });
  return Response.json(travelData(store(), admin), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return Response.json({ error: "Please send a JSON request." }, { status: 415 });
  const parsed = travelAction.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Check the details and try again." }, { status: 400 });
  const input = parsed.data;
  if (!demo()) return authorized(request, "travel." + input.action, async (actor, correlation) => {
    if (input.action === "status" || new URL(request.url).searchParams.has("admin")) return fail(403);
    if (input.action === "book") {
      if (input.payment !== "charged") return fail(400);
      if (actor.backend) {
        const { productId, requestId, from, city, date, end, people, traveller, deluxe } = input;
        return travelApi(actor.backend, correlation, "/bookings", "POST",
          { productId, requestId, from, city, date, end: end || null, people, traveller, deluxe });
      }
      const rejection = await limited("book", actor.id, 15);
      if (rejection) return rejection;
    } else if (actor.backend) return travelApi(actor.backend, correlation, "/profile", "PUT", input.profile);
    const result = await changeTravel(actor.id, input, correlation);
    return result ? Response.json(result) : fail(400, "Check your trip details and retry.");
  });
  if (parsed.data.action === "status" && new URL(request.url).searchParams.get("admin") !== "1")
    return Response.json({ error: "Switch to the local admin simulator." }, { status: 403 });
  try {
    const result = applyAction(store(), parsed.data);
    return result ? Response.json(result) :
      Response.json({ error: "Check your route, travel dates and guest count." }, { status: 400 });
  } catch {
    return Response.json({ error: "Unable to save. Please retry." }, { status: 503 });
  }
}
