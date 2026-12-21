import { local } from "./mail";

// Only server code gets this client. Never forward browser headers or follow redirects with a session.
export function backendClient(token: string) {
  if (!process.env.WAYPOINT_API_URL) return;
  const origin = new URL(process.env.WAYPOINT_API_URL);
  if (origin.protocol !== "https:" && !(local() && origin.protocol === "http:" &&
      ["127.0.0.1", "localhost", "backend"].includes(origin.hostname))) throw new Error("Invalid API origin");

  async function request(path: string, id: string, method = "GET", body?: object) {
    return fetch(new URL("/api/" + path, origin), {
      method, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + token, "X-Request-ID": id, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  async function read(path: string) {
    const response = await request("support/" + path, crypto.randomUUID());
    if (response.status === 404) return;
    if (!response.ok) throw new Error("Support unavailable");
    return response.json();
  }
  return { request, read };
}

export type Backend = NonNullable<ReturnType<typeof backendClient>>;
