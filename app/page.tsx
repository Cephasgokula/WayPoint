import { today } from "../lib/catalog";
import Portal from "./portal";

export const dynamic = "force-dynamic";

export default function Home() {
  return <Portal day={today()} />;
}
