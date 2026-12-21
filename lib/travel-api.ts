import type { Backend } from "./backend";
import { fail } from "./http";

export async function travelApi(api: Backend, id: string, path = "", method = "GET", body?: object) {
  const response = await api.request("travel" + path, id, method, body);
  if (response.status === 401) return fail(401, "Please sign in again.");
  if (response.status >= 500) return fail(503, "Service unavailable. Please retry.");
  const headers = new Headers();
  for (const key of ["content-type", "content-disposition", "retry-after"]) {
    const value = response.headers.get(key);
    if (value) headers.set(key, value);
  }
  return new Response(response.body, { status: response.status, headers });
}
