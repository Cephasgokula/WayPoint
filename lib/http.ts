import { createHash, randomUUID } from "node:crypto";
import { correlation, identity, type Actor } from "./auth";
import { pool } from "./postgres";

export function fail(status: number, error = "Unable to complete this request.") {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function limited(scope: string, key: string, limit: number) {
  const hash = createHash("sha256").update(scope + ":" + key).digest("hex");
  const result = await pool().query(`INSERT INTO rate_limits AS r VALUES($1,now()+interval '1 minute',1)
    ON CONFLICT(key) DO UPDATE SET
      hits=CASE WHEN r.until_time<=now() THEN 1 ELSE r.hits+1 END,
      until_time=CASE WHEN r.until_time<=now() THEN excluded.until_time ELSE r.until_time END
    RETURNING hits`, [hash]);
  if (result.rows[0].hits > limit)
    return Response.json({ error: "Too many requests. Retry in one minute." }, { status: 429, headers: { "Retry-After": "60" } });
}

export async function logged(request: Request, action: string, handler: (id: string, context: { actor?: string }) => Promise<Response>) {
  const id = randomUUID();
  const start = Date.now();
  const context: { id: string; actor?: string; mailFailed?: boolean } = { id };
  let result: Response;
  try {
    if (request.method === "POST" && request.headers.get("origin") !== process.env.BETTER_AUTH_URL)
      result = fail(403);
    else if (request.method === "POST" && !request.headers.get("content-type")?.startsWith("application/json"))
      result = fail(415);
    else result = await correlation.run(context, () => handler(id, context));
    if (context.mailFailed) result = fail(503, "We couldn’t send the email. Please try again later.");
  } catch {
    result = fail(503, "Service unavailable. Please retry.");
  }
  console.info(JSON.stringify({ time: new Date().toISOString(), correlation: id, action, actor: context.actor,
    method: request.method, status: result.status, ms: Date.now() - start }));
  result.headers.set("X-Request-ID", id);
  result.headers.set("Cache-Control", "no-store");
  return result;
}

export function authorized(request: Request, action: string, handler: (actor: Actor, id: string) => Promise<Response>) {
  return logged(request, action, async (id, context) => {
    const actor = await identity(request.headers);
    if (!actor) return fail(401, "Please sign in again.");
    context.actor = actor.id;
    return handler(actor, id);
  });
}
