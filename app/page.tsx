import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { today } from "../lib/catalog";
import { identity, provider } from "../lib/auth";
import { demo } from "../lib/postgres";
import Portal from "./portal";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (demo()) return <Portal day={today()} staff/>;
  const actor = await identity(await headers());
  if (!actor) redirect("/login");
  return <Portal day={today()} staff={actor.role !== "customer"} user={actor.id} provider={provider()}/>;
}
