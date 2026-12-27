// Renders each owner mail with sample data into a folder as .html files, to look at in a browser. The wordmark (cid in the real mail) becomes a data URI here only.
// Usage: node --experimental-strip-types scripts/preview-owner-mails.ts <folder>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { wordmarkAttachments } from "../src/mail-layout.ts";
import { renderDigest } from "../src/lead-digest.ts";
import { renderInstant } from "../src/lead-notify.ts";
import { loadSpendSettings, renderBurnAlert, type CostFigures } from "../src/spend.ts";

const dir = process.argv[2];
if (!dir) { console.error("Usage: preview-owner-mails.ts <folder>"); process.exit(1); }
mkdirSync(dir, { recursive: true });
const save = (name: string, html: string): void => { writeFileSync(join(dir, name), wordmarkAttachments().reduce((page, a) => page.replace(`cid:${a.cid}"`, `data:image/png;base64,${a.content.toString("base64")}"`), html)); console.log(join(dir, name)); };

const T = Date.UTC(2026, 11, 9, 8, 30);
const rows = [
  { id: 1, ts: T, purpose: "stay_in_touch", email: "anna.keller@acme-gmbh.example", email_kind: "business", consent_id: "stay-in-touch-v1", note: "We chase 40 numbers every month across five teams. Can Ziffr collect them by email?" },
  { id: 2, ts: T - 3_600_000, purpose: "followup", email: "sam@freemail.example", email_kind: "free_mail", consent_id: null, note: "" },
];
const figures: CostFigures = { yesterdayChats: 12, yesterdayCalls: 31, todayUsd: 1.18, monthUsd: 9.4, totalUsd: 31.75, allChats: 140, credit: null, creditsLeft: null, lowCreditUsd: null };
const base = { spentUsd: 2.34, capUsd: 5, alerts: [], figures };
save("digest.html", renderDigest(rows, 2, { business: 1, free: 1 }, base).html);
save("digest-alerts.html", renderDigest(rows.slice(0, 1), 1, { business: 1, free: 0 }, { ...base, alerts: [{ kind: "spend80", ts: T }, { kind: "daily_cap", ts: T }], figures: { ...figures, credit: { balanceUsd: 20, asOf: "2026-12-01" }, creditsLeft: 3.2, lowCreditUsd: 5 } }).html);
save("digest-spend-only.html", renderDigest([], 0, { business: 0, free: 0 }, { ...base, alerts: [{ kind: "kill_switch", ts: T }] }).html);
save("instant.html", renderInstant({ ...rows[0], consent_ts: T, language: "en" }).html);
save("burn-alert.html", renderBurnAlert("$0.64 in the last hour, above the limit of $0.50", loadSpendSettings({})).html);
