// Deletes every lead row of one address and prints how many. Run: `pnpm --filter @ziffr/agent leads:forget <email>`.
import { DatabaseSync } from "node:sqlite";
import { forgetEmail } from "../src/leads-admin.ts";
import { loadConfigDbPath } from "./db-path.ts";

const email = process.argv[2];
if (!email || !email.includes("@")) { console.error("usage: leads:forget <email>"); process.exit(2); }
console.log(`deleted ${forgetEmail(new DatabaseSync(loadConfigDbPath()), email)} row(s)`);
