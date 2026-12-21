import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { identity } from "../../lib/auth";
import { demo } from "../../lib/postgres";
import Lab from "./lab";
import Desk from "./desk";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (demo()) return <Lab/>;
  const actor = await identity(await headers());
  if (!actor) redirect("/login");
  if (actor.role === "customer") redirect("/");
  return <Desk user={actor.id}/>;
}
