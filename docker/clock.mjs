// The scheduler of a Docker Compose Installation (spec 0015; the jobs: docs/guides/jobs.md). Calls the app's jobs
// with the job secret: Workflows at the start of every hour (each workspace runs at its own hour), deliveries every
// five minutes. A failed call is logged and tried at the next turn; the jobs themselves catch up on what was missed.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { demoChangesOn, demoResetDue, showcaseTurnGoesOn } from "./clock-schedule.mjs";

const APP = process.env.ZIFFR_APP_URL || "http://app:3000";
// Touched on every turn; the health check in docker/compose.yml looks at its age.
const ALIVE = "/tmp/ziffr-clock-alive";
const SECRET = process.env.ZIFFR_JOB_SECRET;
if (!SECRET || SECRET.length < 32) {
  console.error("Ziffr clock: ZIFFR_JOB_SECRET is missing or shorter than 32 characters.");
  process.exit(1);
}

/** Calls one job; answers its JSON body (or null). `quietIdle`: a job that did nothing (`ran: false`) says nothing. */
async function call(job, quiet404 = false, quietIdle = false) {
  try {
    const res = await fetch(`${APP}/api/jobs/${job}`, {
      method: "POST",
      headers: { authorization: `Bearer ${SECRET}` },
      signal: AbortSignal.timeout(10 * 60_000),
    });
    // A job for something this Installation does not offer (no demo, no trials) answers 404: nothing to say.
    if (quiet404 && res.status === 404) return null;
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* not JSON: logged below */ }
    if (quietIdle && body?.ran === false) return body;
    console.log(`${new Date().toISOString()} ${job}: ${res.status} ${text.slice(0, 200)}`);
    return body;
  } catch (e) {
    console.error(`${new Date().toISOString()} ${job}: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

// Showcase jobs (spec 0101): every turn, one step of one job, and up to three more at once while there are steps to do. Where
// Showcases are off the job answers 404 and the clock says nothing; with nothing queued it says nothing either.
let showcaseBusy = false;
async function showcaseTurn() {
  if (showcaseBusy) return;
  showcaseBusy = true;
  try {
    for (let steps = 1, answer = await call("showcase", true, true); showcaseTurnGoesOn(answer, steps); steps++) answer = await call("showcase", true, true);
  } finally {
    showcaseBusy = false;
  }
}

// Stored sums of Hierarchies (spec 0131): every five seconds, so that one changed value reaches the top within ten. With
// nothing marked a call is one query and says nothing.
let sumsBusy = false;
async function sumsTurn() {
  if (sumsBusy) return;
  sumsBusy = true;
  try {
    await call("hierarchy-sums", true, true);
  } finally {
    sumsBusy = false;
  }
}
setInterval(() => void sumsTurn(), 5_000);

// The demo is seeded again every night, at 03:30 UTC, away from the hour when Workflows run, so its made-up history
// keeps reaching up to today (visitors cannot change it). Trials are reminded, closed and deleted every hour at twenty
// past (spec 0021). Both are offered from the settings file or the Installation settings page (spec 0025), so the
// clock calls them unless docker/init.mjs says no, and a job for something not offered answers 404 quietly.
const DEMO_RESET = process.env.ZIFFR_DEMO_RESET !== "0";
// Where visitors may change the demo (spec 0051: ZIFFR_DEMO_CHANGES, in effect only in a demo-only Ziffr; the setting
// does not exist as a page setting yet), the job is called every 15 minutes, at 10, 25, 40 and 55 past, and resets only
// a demo a visitor changed or one that is no longer young. Off, as today: nightly at 03:30 UTC.
// The clock sees both settings only because docker/init.mjs writes them into its settings file (docker/clock-schedule.mjs).
const DEMO_CHANGES = demoChangesOn(process.env);
const TRIAL_CLEANUP = process.env.ZIFFR_TRIAL_CLEANUP !== "0";

// The Usage Feed (spec 0031) is a Feed, outside Ziffr (ADR 0006): a program of its own that the clock only starts, as
// a cron would. Off unless both keys are in the clock's settings (docker/init.mjs writes them from the settings file
// and nowhere else): no keys, no child, no outgoing request. It does not get the job secret.
// A Showcase-only Installation calls nothing outside (spec 0101 decision 30): no keys there, and the Usage Feed stays off even if some are left.
const SHOWCASE_ONLY = ["1", "true", "yes"].includes((process.env.ZIFFR_SHOWCASE_ONLY ?? "").trim().toLowerCase());
const USAGE_FEED = !SHOWCASE_ONLY && Boolean(process.env.ZIFFR_USAGE_KEY?.trim() && process.env.ZIFFR_USAGE_FEED_KEY?.trim());

/** Runs the Usage Feed once with a week of backfill and logs its summary line and exit code; a failed run is tried the next day. */
function runUsageFeed() {
  const { ZIFFR_JOB_SECRET: _secret, ...rest } = process.env;
  const child = spawn(process.execPath, ["docker/usage-feed.mjs", "run", "--backfill", "7"], {
    env: { ...rest, ZIFFR_APP_URL: APP },
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 10 * 60_000,
  });
  let out = "";
  const keep = (chunk) => { out = (out + chunk).slice(-2000); };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  child.on("error", (e) => console.error(`${new Date().toISOString()} usage-feed: ${e.message}`));
  child.on("close", (code) => {
    const line = out.trim().split("\n").pop() ?? "";
    console.log(`${new Date().toISOString()} usage-feed: exit ${code}${line ? `: ${line.slice(0, 300)}` : ""}`);
  });
}

// One turn a minute: replies from the Mailbox, deliveries on every fifth minute, Workflows on the hour.
let last = -1;
setInterval(() => {
  writeFileSync(ALIVE, "");
  void showcaseTurn();
  const now = new Date();
  const minute = Math.floor(now.getTime() / 60_000);
  if (minute === last) return;
  last = minute;
  if (now.getUTCMinutes() % 5 === 0) void call("deliveries");
  // Scheduled Exports (spec 0132): every five minutes; the files past their time are deleted and what is due is written, once per due time.
  if (now.getUTCMinutes() % 5 === 0) void call("exports");
  // Replies by email through the Mailbox (spec 0083): every minute; with no Mailbox set up the job answers "off" at once.
  void call("replies");
  // Workspace Keys (spec 0028): every five minutes, two past, the rows still in clear are sealed a little at a time; a
  // turn with nothing to do is a few counts, and without ZIFFR_SECRETS_KEY it only answers that it waits.
  if (now.getUTCMinutes() % 5 === 2) void call("workspace-keys");
  // Calculated Metrics over offered numbers (spec 0104): every five minutes, three past; a run with nothing new is a few counts, and
  // without Offers switched on it writes nothing.
  if (now.getUTCMinutes() % 5 === 3) void call("calculated");
  if (now.getUTCMinutes() === 0) void call("workflows");
  // Account and Workspace deletions (spec 0071): every five minutes, four past. Only requests whose day has come run;
  // without this call they wait for ever.
  if (now.getUTCMinutes() % 5 === 4) void call("account-deletions");
  // Chat Proposals (spec 0123): every five minutes, one past. A proposal whose ten minutes are over is ended and what it held against the
  // daily cap is given back; a press is refused at its time without this call, which is the clean-up and the deletion after 30 days.
  if (now.getUTCMinutes() % 5 === 1) void call("chat-proposals");
  // Assistant Proposals (spec 0134): every minute, because what waits five minutes after a spoken yes leaves through this call.
  void call("assistant-proposals");
  // Heads-ups (spec 0041): every hour, ten past; a Workspace is scanned at most every six hours, so most calls are a few counts.
  if (now.getUTCMinutes() === 10) void call("heads-ups");
  // Release Reminders (spec 0081): every hour, half past; each list is reminded at most once per period, so most calls are a few counts.
  if (now.getUTCMinutes() === 30) void call("release-reminders");
  // Organisation Requests (spec 0114): daily at 05:10 UTC; an Owner or Admin who has not answered after 14 days is reminded once.
  if (now.getUTCHours() === 5 && now.getUTCMinutes() === 10) void call("organisation-requests");
  // Billing mails (spec 0114a): hourly, five past; tells Organisation Admins who now holds billing, and sends the one-time migration mails. Does nothing while billing is not at the Organisation.
  if (now.getUTCMinutes() === 5) void call("billing-mails");
  if (demoResetDue(now, process.env)) void call("demo-reset", true);
  if (TRIAL_CLEANUP && now.getUTCMinutes() === 20) void call("trial-cleanup", true);
  // Unused Workspaces (spec 0029): daily at 04:10 UTC; it does nothing unless ZIFFR_DELETE_UNUSED_AFTER_DAYS is set.
  if (now.getUTCHours() === 4 && now.getUTCMinutes() === 10) void call("unused-workspaces");
  // Usage figures (spec 0031): the day's rollup, daily at 04:40 UTC; it only counts, and sends nothing anywhere.
  if (now.getUTCHours() === 4 && now.getUTCMinutes() === 40) void call("usage-rollup");
  // Old network addresses of the Installation's audit (spec 0084): daily at 04:50 UTC, those older than 90 days are cleared.
  if (now.getUTCHours() === 4 && now.getUTCMinutes() === 50) void call("audit-addresses");
  // ...and the Usage Feed at 05:00 UTC, after the rollup, only where it was turned on with its two keys.
  if (USAGE_FEED && now.getUTCHours() === 5 && now.getUTCMinutes() === 0) runUsageFeed();
  // The monthly usage digest (spec 0031): daily at 07:00 UTC; the job acts on days 1 to 7 of a month, once per Owner and
  // month, queues the emails and does nothing without working email.
  if (now.getUTCHours() === 7 && now.getUTCMinutes() === 0) void call("usage-digest");
  // Tips (spec 0091): hourly in the daytime, 45 past, 07 to 16 UTC, so none lands at night in Europe. A person gets at
  // most one in the rhythm of the spec however often it is called; it does nothing while Tips are off or without email.
  if (now.getUTCHours() >= 7 && now.getUTCHours() <= 16 && now.getUTCMinutes() === 45) void call("tips");
  // Retention (spec 0033): daily at 02:40 UTC, away from the other jobs. Confirmed Retentions start and are reminded of,
  // then old values are condensed or deleted in small steps; it does nothing where no Metric has a Retention.
  if (now.getUTCHours() === 2 && now.getUTCMinutes() === 40) void call("retention");
  // Ask Ziffr questions (spec 0119, Privacy): daily at 02:45 UTC; the log rows past their 30 days are deleted, the usage counts stay.
  if (now.getUTCHours() === 2 && now.getUTCMinutes() === 45) void call("ask-log");
  // Raw Records (spec 0110, ticket 4): daily at 02:50 UTC, after Retention. Periods that locked without their roll-up are caught up, and
  // periods that ended N days ago and were never locked are folded into their summary; it does nothing where there is nothing to roll up.
  if (now.getUTCHours() === 2 && now.getUTCMinutes() === 50) void call("raw-records");
}, 15_000);
writeFileSync(ALIVE, "");
console.log(`Ziffr clock: calling ${APP} (Workflows and Heads-ups hourly, replies from the Mailbox every minute, deliveries, Scheduled Exports, deletions that are due and the Workspace Keys' re-encryption every five minutes${DEMO_RESET ? (DEMO_CHANGES ? ", the demo's reset every 15 minutes when it was changed" : ", the demo's seed nightly at 03:30 UTC where it is offered") : ""}${TRIAL_CLEANUP ? ", trials hourly where they are offered" : ""}, unused Workspaces daily, Retention daily at 02:40 UTC, Raw Records daily at 02:50 UTC, Tips hourly from 07:45 to 16:45 UTC where they are offered, Showcase jobs every 15 seconds where Showcases are on${USAGE_FEED ? ", the Usage Feed daily at 05:00 UTC" : ""}).`);
