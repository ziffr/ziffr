// The service's own small database: one SQLite file for counters, sessions, the usage log, leads, the answer cache and the
// list of unanswered questions (spec 0099, ticket 4). It holds no visitor addresses of the network (only salted hashes); it does hold the email addresses visitors leave in the lead form, with the consent sentence for "stay in touch" rows. No Ziffr data.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** Opens (and creates) the database at `path`, or in memory for ":memory:". */
export function openDb(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, n INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    -- Every counted request deletes expired rows by expires_at; IF NOT EXISTS also adds the index to databases made before it.
    CREATE INDEX IF NOT EXISTS counters_exp ON counters(expires_at);
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, ip_hash TEXT NOT NULL, created_at INTEGER NOT NULL,
      turns INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, cut TEXT);
    CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, session TEXT NOT NULL, ip_hash TEXT NOT NULL,
      input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL,
      cost_usd REAL NOT NULL, turn INTEGER NOT NULL, cut TEXT);
    CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY, cost_usd REAL NOT NULL DEFAULT 0, calls INTEGER NOT NULL DEFAULT 0,
      alerted50 INTEGER NOT NULL DEFAULT 0, alerted80 INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, session TEXT NOT NULL, ip_hash TEXT NOT NULL,
      email TEXT NOT NULL, note TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS answer_cache (key TEXT PRIMARY KEY, answer TEXT NOT NULL, digest_hash TEXT NOT NULL, ts INTEGER NOT NULL);
    -- Spend and kill-switch events for the owner's daily mail: one row per kind and day (first time it happened), reported_at set when mailed.
    CREATE TABLE IF NOT EXISTS alerts (kind TEXT NOT NULL, day TEXT NOT NULL, ts INTEGER NOT NULL, reported_at INTEGER, PRIMARY KEY (kind, day));
    -- When the notifier last mailed each burn-alert reason (at most one mail per reason per 6 hours; survives restarts).
    CREATE TABLE IF NOT EXISTS owner_alerts (reason TEXT PRIMARY KEY, last_sent INTEGER NOT NULL);
    -- Calendly bookings already handled by the notifier (spec 0099, "Booking mail"): only Calendly addresses (URIs) and times, never a name or an email.
    CREATE TABLE IF NOT EXISTS bookings (event_uri TEXT NOT NULL, invitee_uri TEXT NOT NULL, mailed_at INTEGER NOT NULL, state TEXT NOT NULL, PRIMARY KEY (event_uri, invitee_uri));
    CREATE TABLE IF NOT EXISTS notifier_state (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS unanswered (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, question TEXT NOT NULL);
  `);
  // Columns added after the first release (a file made by an older version gets them here; SQLite has no ADD COLUMN IF NOT EXISTS).
  const have = new Set((db.prepare("PRAGMA table_info(leads)").all() as Array<{ name: string }>).map((c) => c.name));
  for (const [name, def] of [
    ["purpose", "TEXT NOT NULL DEFAULT 'followup'"], ["email_kind", "TEXT"], ["mx_checked", "INTEGER"],
    ["consent_id", "TEXT"],
    // The Business contact form on the pricing page (purpose "business"); NULL for chat leads.
    ["name", "TEXT"], ["company", "TEXT"], ["people", "TEXT"], ["plan", "TEXT"], ["consent_text", "TEXT"], ["consent_ts", "INTEGER"], ["language", "TEXT"],
    // When the daily summary mail listed the lead; NULL (also for rows from before) means not yet reported.
    ["notified_at", "INTEGER"],
    // The instant mail (leads-notify service), independent of notified_at: when it was handled and whether a mail was "sent" or skipped by the flood guard ("skipped").
    ["instant_at", "INTEGER"], ["instant_state", "TEXT"],
  ]) if (!have.has(name)) db.exec(`ALTER TABLE leads ADD COLUMN ${name} ${def}`);
  const hasStay = (db.prepare("PRAGMA table_info(sessions)").all() as Array<{ name: string }>).some((c) => c.name === "stay_offered");
  if (!hasStay) db.exec("ALTER TABLE sessions ADD COLUMN stay_offered INTEGER NOT NULL DEFAULT 0");
  // Set once the visitor of this session has written a language other than English (script check or the model's flag): never offered "stay in touch" then.
  const hasLang = (db.prepare("PRAGMA table_info(sessions)").all() as Array<{ name: string }>).some((c) => c.name === "non_english");
  if (!hasLang) db.exec("ALTER TABLE sessions ADD COLUMN non_english INTEGER NOT NULL DEFAULT 0");
  return db;
}
