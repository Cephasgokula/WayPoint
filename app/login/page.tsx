import { redirect } from "next/navigation";
import { demo } from "../../lib/postgres";
import { mailMode } from "../../lib/mail";
import { provider } from "../../lib/auth";
import { Login } from "./form";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; error?: string; verified?: string }> }) {
  if (demo()) redirect("/");
  const { token, error, verified } = await searchParams;
  return <Login modeOfDelivery={mailMode()} verified={verified === "1"} provider={provider()} token={token} error={!!error}/>;
}
