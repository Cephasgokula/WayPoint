import { Pool } from "pg";

const shared = globalThis as typeof globalThis & { waypointPool?: Pool };
export function pool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  return shared.waypointPool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 10,
    // The default "$user" path would shadow public after Flyway creates the waypoint schema.
    options: process.env.PGOPTIONS || "-c search_path=public",
    connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 });
}

export function demo() {
  return !process.env.DATABASE_URL && (process.env.NODE_ENV !== "production" ||
    (!process.env.WAYPOINT_ENV && process.env.WAYPOINT_DEMO === "1"));
}
