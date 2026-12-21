import { demo, pool } from "../../../lib/postgres";
import { auth } from "../../../lib/auth";

export async function GET() {
  try {
    if (!demo()) {
      auth();
      await pool().query("SELECT 1 FROM staff LIMIT 0");
    }
    return Response.json({ ok: true });
  } catch { return Response.json({ ok: false }, { status: 503 }); }
}
