import { userInfo } from "node:os";
import { migrate, staff, importDemo, generate } from "./store";
import { pool } from "../lib/postgres";

async function main() {
  const [, , command, arg, role, team] = process.argv;
  switch (command) {
    case "migrate": return migrate();
    case "fixtures": return console.log(await importDemo());
    case "import": if (arg) return console.log(await importDemo(arg)); break;
    case "generate": return generate();
    case "staff": if (arg && role) return staff("cli:" + userInfo().username, arg, role, team); break;
  }
  throw new Error("Expected migrate, fixtures, import <sqlite>, generate or staff <email> <agent|admin|revoke> [team]");
}
main().finally(() => pool().end());
