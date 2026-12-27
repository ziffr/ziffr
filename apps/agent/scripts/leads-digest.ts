// The daily lead summary mail. Run once a day by the server's scheduler: `pnpm --filter @ziffr/agent leads:digest`.
// Needs DB_PATH like the service, plus ZIFFR_SMTP_URL (the app's own setting), AGENT_DIGEST_TO and optionally AGENT_MAIL_FROM (@ziffr.net, default hello@ziffr.net). Exit code 1 when the mail could not be sent (nothing is marked, the next run retries), 2 for a wrong setting.
import { DatabaseSync } from "node:sqlite";
import nodemailer from "nodemailer";
import { inZiffrsLayout } from "../src/mail-layout.ts";
import { openDb } from "../src/db.ts";
import { DigestConfigError, loadDigestConfig, runDigest } from "../src/lead-digest.ts";
import { loadConfigDbPath } from "./db-path.ts";

let cfg;
try { cfg = loadDigestConfig(process.env); } catch (e) {
  console.error(e instanceof DigestConfigError ? e.message : "bad settings"); process.exit(2);
}
const db: DatabaseSync = openDb(loadConfigDbPath());
try {
  const r = await runDigest(db, inZiffrsLayout(nodemailer.createTransport(cfg.smtpUrl)), cfg, Date.now());
  console.log(r.sent ? `mailed ${r.sent} lead(s)` : "no new leads, no mail");
} catch (e) {
  // Only the error code, never the message: it may carry the SMTP login.
  console.error(`could not send the summary (${(e as { code?: string }).code ?? "error"}); nothing was marked, the next run retries`);
  process.exit(1);
}
