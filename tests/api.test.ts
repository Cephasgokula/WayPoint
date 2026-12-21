import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { GET, POST } from "../app/api/lab/route";
import type { DB } from "../lib/db";
import type { Snapshot } from "../lib/session";

const url = "http://localhost/api/lab";
function post(body: object) {
  return POST(new Request(url, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body) }));
}

it("rejects an injected customer and streams the plan before tool events, then restores the committed result", async () => {
  const dir = mkdtempSync(join(tmpdir(), "travel-sse-"));
  vi.stubEnv("DEMO_DB", join(dir, "stream.sqlite"));
  vi.stubEnv("AGENT_MODE", "offline");
  vi.stubEnv("WAIT_MS", "5000");
  vi.stubEnv("TIMEOUT_MS", "30000");
  try {
    const { id } = await (await post({ action: "new", scenario: "fast" })).json();
    const input = { action: "send", chatId: id, requestId: randomUUID(), message: "Flight BK1002" };
    expect((await post({ ...input, customerId: "C9001" })).status).toBe(400);
    const connect = () => GET(new Request(url + "?chat=" + id));
    const response = await connect();
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    const next = async (): Promise<Snapshot> => JSON.parse((await reader.read()).value!.slice(6));
    expect((await next()).messages).toEqual([]);
    const sending = post(input);
    const first = (await next()).runs[0];
    expect(first.trace).toMatchObject({ plan: ["getFlightDetails", "Reply to customer"], events: [] });
    expect(first.outcome).toBe("running");
    expect((await next()).runs[0].trace.events[0].tool).toBe("getFlightDetails");
    const final = await next();
    expect((await sending).ok).toBe(true);
    expect(final.runs[0].outcome).toBe("answered");
    expect(final.messages[1].body).toContain("SK 482");
    await reader.cancel();
    const reload = (await connect()).body!.getReader();
    expect(JSON.parse(new TextDecoder().decode((await reload.read()).value).slice(6))).toEqual(final);
    await reload.cancel();
  } finally {
    const shared = globalThis as typeof globalThis & { travelLab?: { db: DB } };
    shared.travelLab?.db.close();
    delete shared.travelLab;
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true });
  }
});
