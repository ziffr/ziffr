// CSV of the leads to stdout. Default: consented stay_in_touch rows. `--all` also prints follow-up rows.
// Run: `pnpm --filter @ziffr/agent leads:export [--all]` (set DB_PATH like the service).
import { DatabaseSync } from "node:sqlite";
import { exportLeadsCsv } from "../src/leads-admin.ts";
import { loadConfigDbPath } from "./db-path.ts";

const db = new DatabaseSync(loadConfigDbPath(), { readOnly: true });
process.stdout.write(exportLeadsCsv(db, { all: process.argv.includes("--all") }));
