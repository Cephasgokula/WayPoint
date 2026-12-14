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
  return Response.json(travelData(store(), admin), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return Response.json({ error: "Please send a JSON request." }, { status: 415 });
  const parsed = travelAction.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Check the details and try again." }, { status: 400 });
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
