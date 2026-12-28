// The first step of an Installation run with Docker Compose (spec 0015, GLOSSARY: Installation). Runs before every
// other service, on every start:
// - On the first start it makes the keys: the JWT secret, the anon and service role keys signed with it, the job
//   secret, ZIFFR_SECRETS_KEY and the database password. They stay in the `keys` volume from then on, so a restart or
//   an upgrade never signs anyone out or loses stored Slack tokens. A value set in .env wins over a kept one.
// - Every start it works out the rest from the settings: the public address, Auth's mail and providers, PostgREST's
//   configuration, and the address Caddy serves.
// It writes one file per service (/keys/<service>.env, read by docker/entrypoint.sh, and /keys/postgrest.conf, since
// PostgREST's image has no shell), each with only what that service needs and readable only by its user. It runs as
// root to hand each file to its user; the keys themselves (/keys/keys.json) only root reads.
import { showcaseOnlyOn, showcaseOnlyProblem } from "./showcase-only.mjs";
import { createHmac, randomBytes } from "node:crypto";
import { chmodSync, chownSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { demoSettingsForClock } from "./clock-schedule.mjs";
import { authAllowList } from "./auth-allow-list.mjs";
import { organisationNameForStart } from "./organisation-name.mjs";

const DIR = process.env.ZIFFR_KEYS_DIR || "/keys";
const env = process.env;
const set = (v) => typeof v === "string" && v.trim() !== "";

// --- Keys: made once, kept in the volume -------------------------------------------------------------------------

const keptFile = `${DIR}/keys.json`;
const firstStart = !existsSync(keptFile);
const kept = firstStart ? {} : JSON.parse(readFileSync(keptFile, "utf8"));
// Whether this Installation started fresh, kept so that a first start whose database step failed still gets the fallback
// Organisation name on the retry, while an Installation that already ran is never renamed by us (#2119).
kept.freshInstall ??= firstStart;
const random = (bytes, enc = "base64url") => randomBytes(bytes).toString(enc);
const keep = (name, make) => (kept[name] ??= make());

const jwtSecret = set(env.ZIFFR_JWT_SECRET) ? env.ZIFFR_JWT_SECRET : keep("jwtSecret", () => random(48));
if (jwtSecret.length < 32) fail("ZIFFR_JWT_SECRET must be at least 32 characters.");

/** A Supabase API key: a JWT with only a role, signed with the JWT secret (HS256), valid for ten years. */
function apiKey(role) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const iat = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role, iss: "supabase", iat, exp: iat + 10 * 365 * 86400 })}`;
  return `${body}.${createHmac("sha256", jwtSecret).update(body).digest("base64url")}`;
}
// The API keys belong to the JWT secret they were signed with: a new secret in .env gets new keys.
if (kept.keysFor !== jwtSecret) {
  kept.anonKey = apiKey("anon");
  kept.serviceRoleKey = apiKey("service_role");
  kept.keysFor = jwtSecret;
}
const dbPassword = set(env.ZIFFR_DB_PASSWORD) ? env.ZIFFR_DB_PASSWORD : keep("dbPassword", () => random(24, "hex"));
// The roles Auth and PostgREST sign in as have passwords of their own: only `db` and `migrate` know the superuser's.
const authPassword = keep("authDbPassword", () => random(24, "hex"));
const restPassword = keep("restDbPassword", () => random(24, "hex"));
keep("jobSecret", () => random(32));
keep("secretsKey", () => randomBytes(32).toString("base64"));
// Signs Auth's calls to Ziffr's Send Email Hook (spec 0025, #198): Ziffr sends sign-in links itself, through the mail
// server in effect, also one saved on the Installation settings page.
keep("authHookSecret", () => `v1,whsec_${randomBytes(32).toString("base64")}`);
// The secret the app and the optional PDF service share (ADR 0022).
const pdfSecret = set(env.ZIFFR_PDF_SECRET) ? env.ZIFFR_PDF_SECRET : keep("pdfSecret", () => random(32));

// Encrypts the credentials Automation keeps. Made once, like the rest, so the `keys` volume's backup holds it.
keep("automationKey", () => random(32, "hex"));

writeAtomic(keptFile, JSON.stringify(kept, null, 2), 0o600);
chownSync(keptFile, 0, 0);

// --- The public address ------------------------------------------------------------------------------------------

const domain = (env.ZIFFR_DOMAIN ?? "").trim().toLowerCase();
if (domain && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
  fail(`ZIFFR_DOMAIN must be a host name such as ziffr.example.com, without https:// or a path (got "${domain}").`);
}
const httpPort = env.ZIFFR_HTTP_PORT || "80";
const httpsPort = env.ZIFFR_HTTPS_PORT || "443";
const siteUrl = (set(env.ZIFFR_SITE_URL)
  ? env.ZIFFR_SITE_URL
  : domain
    ? `https://${domain}${httpsPort === "443" ? "" : `:${httpsPort}`}`
    : `http://localhost${httpPort === "80" ? "" : `:${httpPort}`}`).replace(/\/$/, "");

// The Admin Address (spec 0066), optional: an address of its own for the Installation's pages. The app reads it as
// every other ZIFFR_ setting; here it only joins Auth's list of addresses. The app itself refuses a wrong one.
let adminOrigin = "";
if (set(env.ZIFFR_ADMIN_URL)) {
  try {
    const url = new URL(env.ZIFFR_ADMIN_URL.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("not http");
    adminOrigin = url.origin;
  } catch {
    fail("ZIFFR_ADMIN_URL must be an address such as https://admin.example.com.");
  }
}

// --- The Organisation's name (#2119) -----------------------------------------------------------------------------

// The migration names the implicit Organisation "Installation"; docker/migrate.mjs renames it to this, only while it still
// has that name. Given (ZIFFR_ORGANISATION_NAME) or, on a fresh Installation, "My organisation".
const organisation = organisationNameForStart({ given: env.ZIFFR_ORGANISATION_NAME, fresh: kept.freshInstall === true });
if (!organisation.ok) fail(`ZIFFR_ORGANISATION_NAME: ${organisation.reason}`);

// --- Mail: the mail server given, or Mailpit inside the stack ------------------------------------------------------

const smtpUrl = set(env.ZIFFR_SMTP_URL) ? env.ZIFFR_SMTP_URL : "smtp://mail:1025";
let smtp;
try {
  smtp = new URL(smtpUrl);
} catch {
  fail("ZIFFR_SMTP_URL must look like smtps://user:password@smtp.example.com:465.");
}
// Without a domain the default sender still needs a dot in its domain: Ziffr only sends from an address that looks
// like one (mailEnabled), and since sign-in links go through Ziffr (#198) a bare "localhost" stopped them all.
const mailFrom = set(env.ZIFFR_MAIL_FROM) ? env.ZIFFR_MAIL_FROM : `Ziffr <ziffr@${domain || "localhost.localdomain"}>`;
const fromMatch = /^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/.exec(mailFrom);
const senderName = fromMatch?.[1]?.trim() || "Ziffr";
const senderAddress = fromMatch ? fromMatch[2].trim() : mailFrom.trim();

// --- Sign-in providers: the same SUPABASE_AUTH_EXTERNAL_* settings as with the Supabase CLI ------------------------

const providers = { GOOGLE: "google", AZURE: "azure", GITHUB: "github", LINKEDIN_OIDC: "linkedin_oidc" };
/** @type {Record<string, string>} */
const providerEnv = {};
for (const [key] of Object.entries(providers)) {
  const id = env[`SUPABASE_AUTH_EXTERNAL_${key}_CLIENT_ID`];
  const secret = env[`SUPABASE_AUTH_EXTERNAL_${key}_SECRET`];
  if (!set(id) || !set(secret)) continue;
  providerEnv[`GOTRUE_EXTERNAL_${key}_ENABLED`] = "true";
  providerEnv[`GOTRUE_EXTERNAL_${key}_CLIENT_ID`] = id;
  providerEnv[`GOTRUE_EXTERNAL_${key}_SECRET`] = secret;
  providerEnv[`GOTRUE_EXTERNAL_${key}_REDIRECT_URI`] = `${siteUrl}/auth/v1/callback`;
}
if (providerEnv.GOTRUE_EXTERNAL_AZURE_ENABLED) providerEnv.GOTRUE_EXTERNAL_AZURE_URL = env.SUPABASE_AUTH_EXTERNAL_AZURE_URL || "https://login.microsoftonline.com/common/v2.0";

// --- What each service reads: only what it needs, readable only by its own user -----------------------------------
// The users are set in docker/compose.yml; a service whose code is broken into finds its own settings and no others.
// Caddy, the one part reachable from outside, gets nothing here: its address comes straight from compose.yml.

// Only the hash of the Automation owner's password belongs in the settings: a password written there stops the start,
// whether Automation is on or not, rather than lie in a file or travel to a service.
if (set(env.ZIFFR_AUTOMATION_OWNER_PASSWORD)) {
  fail(
    "ZIFFR_AUTOMATION_OWNER_PASSWORD must not be in the settings: remove it and set only its hash, " +
      "ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH (docker/README.md, \"Automation\").",
  );
}

const UID = { db: 0, app: 1000, migrate: 1001, auth: 1002, rest: 1003, clock: 1004, pdf: 1005, automation: 1000 };
// The optional PDF service (ADR 0022), on when compose was started with the `pdf` profile. Its secret is shared with the
// app alone and is all that service knows.
const pdfOn = (env.COMPOSE_PROFILES ?? "").split(",").map((p) => p.trim()).includes("pdf");
// The optional ngrok tunnel (compose.yml `tunnel`) goes to Automation's webhooks and forms and needs a token of its own.
const profiles = (env.COMPOSE_PROFILES ?? "").split(",").map((p) => p.trim());
const tunnelOn = profiles.includes("tunnel");
if (tunnelOn && !profiles.includes("automation")) fail("The `tunnel` profile needs the `automation` profile: a tunnel leads to Automation's webhooks only.");
// The token itself is never written or echoed here: only whether there is one.
if (tunnelOn && !set(env.NGROK_AUTHTOKEN) && !set(env.NGROK_AUTHTOKEN_SET)) {
  fail("The `tunnel` profile needs NGROK_AUTHTOKEN in the settings file. Set it, or take `tunnel` out of COMPOSE_PROFILES.");
}
// Said with every refusal of a tunnel: a container started before stays until it is removed.
const REMOVE_TUNNEL = "A tunnel that runs already is removed with: docker compose --profile tunnel rm -sf tunnel tunnel-gate";
// The optional Automation (it runs on n8n), on with the `automation` profile (compose.yml). Its name is its own host
// under the domain, or automation.internal inside the stack without one; compose.yml works it out the same way.
const automation = (env.COMPOSE_PROFILES ?? "").split(",").map((p) => p.trim()).includes("automation") ? automationSettings() : null;
const jobSecret = set(env.ZIFFR_JOB_SECRET) ? env.ZIFFR_JOB_SECRET : kept.jobSecret;
const authHookSecret = set(env.ZIFFR_AUTH_HOOK_SECRET) ? env.ZIFFR_AUTH_HOOK_SECRET : kept.authHookSecret;
// The demo is offered on a laptop; on a domain only when asked for (ZIFFR_DEMO=1), as an Installation for a team
// should not let strangers in without signing in.
// A public demo and nothing else (ZIFFR_DEMO_ONLY=1): the demo is on, Auth makes no accounts, and the clock resets the
// demo every night.
const demoOnly = env.ZIFFR_DEMO_ONLY === "1";
// Showcases only (spec 0101 decision 30): no sign-up in Auth, and no mail server, provider or Usage Feed to be set.
const showcaseOnly = showcaseOnlyOn(env);
const showcaseProblem = showcaseOnlyProblem(env);
if (showcaseProblem) fail(showcaseProblem);
const demo = demoOnly ? "1" : set(env.ZIFFR_DEMO) ? env.ZIFFR_DEMO : domain ? "0" : "1";
// Given in the settings file (or a demo-only Ziffr), the demo setting is the server's. So is "off" on a domain: the
// middleware reads only the environment, so a demo off there keeps the demo's cookie from passing it at all, as
// before. On a laptop the demo is only the default, which the Installation settings page may change (spec 0025).
const demoFixed = demoOnly || set(env.ZIFFR_DEMO) || demo === "0";

// The app's own settings from .env (Slack, replies by email, providers offered, the user guide…): every ZIFFR_*
// setting except those that belong to the stack, never Auth's provider secrets or the keys made here.
const STACK_ONLY = new Set(["ZIFFR_DB_PASSWORD", "ZIFFR_JWT_SECRET", "ZIFFR_DOMAIN", "ZIFFR_HTTP_PORT", "ZIFFR_HTTPS_PORT", "ZIFFR_MAIL_PORT", "ZIFFR_IMAGE", "ZIFFR_KEYS_DIR", "ZIFFR_ORGANISATION_NAME", "ZIFFR_PDF_SECRET", "ZIFFR_PDF_RENDER_URL", "ZIFFR_PAGE_PROCESSES", "ZIFFR_PDF_DIR", "ZIFFR_PROXY_SITES_DIR"]);
// Of Automation the app gets only what is worked out for it above, never its owner's password hash.
for (const k of ["", "_DOMAIN", "_PORT", "_PUBLIC", "_OWNER_EMAIL", "_OWNER_PASSWORD", "_OWNER_PASSWORD_HASH", "_OWNER", "_EDITOR_URL", "_MCP", "_WEBHOOK_URL", "_HOOKS_PORT", "_DATA_DIR", "_URL", "_ZIFFR_URL", "_DIR"]) STACK_ONLY.add(`ZIFFR_AUTOMATION${k}`);
// The Usage Feed (spec 0031) runs from the clock, which gets these in its own file below; the app never reads them.
const USAGE_FEED_SETTINGS = ["ZIFFR_USAGE_KEY", "ZIFFR_USAGE_FEED_KEY", "ZIFFR_USAGE_SOURCE_URL", "ZIFFR_USAGE_FEED_URL"];
for (const k of USAGE_FEED_SETTINGS) STACK_ONLY.add(k);
const appOwn = Object.fromEntries(Object.entries(env).filter(([k, v]) => k.startsWith("ZIFFR_") && !STACK_ONLY.has(k) && set(v)));

const files = {
  app: {
    ...appOwn,
    ...(pdfOn ? { ZIFFR_PDF_RENDER_URL: "http://pdf:3100", ZIFFR_PDF_SECRET: pdfSecret } : {}),
    ...(automation ? automation.app : {}),
    SUPABASE_URL: "http://proxy:8000",
    // The app's reads and changes go straight to PostgREST: a page makes dozens, and the proxy only takes a path prefix off.
    SUPABASE_REST_URL: "http://rest:3000",
    SUPABASE_PUBLIC_URL: siteUrl,
    SUPABASE_ANON_KEY: kept.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: kept.serviceRoleKey,
    ZIFFR_SITE_URL: siteUrl,
    // Mailpit and a sender on the domain are only defaults (spec 0025): a mail server saved on the Installation
    // settings page wins over them, while one given in the settings file wins over the page.
    ...(set(env.ZIFFR_SMTP_URL) ? { ZIFFR_SMTP_URL: smtpUrl } : { ZIFFR_SMTP_URL_DEFAULT: smtpUrl }),
    ...(set(env.ZIFFR_MAIL_FROM) ? { ZIFFR_MAIL_FROM: mailFrom } : { ZIFFR_MAIL_FROM_DEFAULT: mailFrom }),
    ZIFFR_JOB_SECRET: jobSecret,
    ZIFFR_AUTH_HOOK_SECRET: authHookSecret,
    ZIFFR_SECRETS_KEY: set(env.ZIFFR_SECRETS_KEY) ? env.ZIFFR_SECRETS_KEY : kept.secretsKey,
    // Caddy adds one hop; another proxy in front of it (ZIFFR_SITE_URL without ZIFFR_DOMAIN) adds its own.
    ZIFFR_PROXY_HOPS: set(env.ZIFFR_PROXY_HOPS) ? env.ZIFFR_PROXY_HOPS : "1",
    // Installation Admins need a code from an authenticator app too (spec 0084 B3): `required` or `off` (the default).
    ZIFFR_ADMIN_MFA: env.ZIFFR_ADMIN_MFA?.trim().toLowerCase() === "required" ? "required" : "off",
    ...(demoFixed ? { ZIFFR_DEMO: demo } : { ZIFFR_DEMO_DEFAULT: demo }),
  },
  migrate: {
    // No TLS inside the stack: the database is reachable only on its own network.
    ZIFFR_DB_URL: `postgresql://postgres:${encodeURIComponent(dbPassword)}@db:5432/postgres?sslmode=disable`,
    SUPABASE_URL: "http://proxy:8000",
    SUPABASE_SERVICE_ROLE_KEY: kept.serviceRoleKey,
    ZIFFR_DEMO: demo,
    // The job that fills the demo must know that nothing may fill it here.
    ...(showcaseOnly ? { ZIFFR_SHOWCASE_ONLY: "1" } : {}),
    // Only what is to be applied; docker/migrate.mjs renames the Organisation while it is still called "Installation".
    ...(organisation.name ? { ZIFFR_ORGANISATION_NAME: organisation.name } : {}),
  },
  // The clock seeds the demo nightly and tends trials hourly wherever they are offered, from this file or the
  // Installation settings page (spec 0025); a job for something not offered answers 404 and the clock says nothing.
  // The Usage Feed is off unless both of its keys are set (then the clock starts it daily); its keys go here and nowhere else.
  clock: {
    ZIFFR_JOB_SECRET: jobSecret,
    // The clock reads only this file: without these two it would call the demo's reset nightly only (spec 0051).
    ...demoSettingsForClock(env),
    ...(set(env.ZIFFR_USAGE_KEY) && set(env.ZIFFR_USAGE_FEED_KEY) ? Object.fromEntries(USAGE_FEED_SETTINGS.filter((k) => set(env[k])).map((k) => [k, env[k]])) : {}),
  },
  // supabase/postgres: the superuser's password, which compose.yml's roles script also gives the roles Auth and
  // PostgREST sign in as. Read by the image's entrypoint, which starts as root.
  db: { POSTGRES_PASSWORD: dbPassword, PGPASSWORD: dbPassword, ZIFFR_AUTH_DB_PASSWORD: authPassword, ZIFFR_REST_DB_PASSWORD: restPassword },
  auth: {
    // Sign-in links make the account (ADR 0003), except in a public demo or a Showcase-only Ziffr, where nobody gets one.
    GOTRUE_DISABLE_SIGNUP: demoOnly || showcaseOnly ? "true" : "false",
    // Authenticator apps (TOTP) for the second factor of Installation Admins (spec 0084 B3). Always on, so an admin can set
    // one up before ZIFFR_ADMIN_MFA=required makes it a must; nobody is asked for a code unless that is set.
    GOTRUE_MFA_TOTP_ENROLL_ENABLED: "true",
    GOTRUE_MFA_TOTP_VERIFY_ENABLED: "true",
    API_EXTERNAL_URL: `${siteUrl}/auth/v1`,
    GOTRUE_DB_DATABASE_URL: `postgresql://supabase_auth_admin:${encodeURIComponent(authPassword)}@db:5432/postgres`,
    GOTRUE_SITE_URL: siteUrl,
    // Sign-in links and providers may also come back to the Admin Address, where one is set (spec 0066).
    GOTRUE_URI_ALLOW_LIST: authAllowList(siteUrl, adminOrigin),
    GOTRUE_JWT_SECRET: jwtSecret,
    GOTRUE_JWT_ISSUER: `${siteUrl}/auth/v1`,
    GOTRUE_MAILER_URLPATHS_CONFIRMATION: `${siteUrl}/auth/v1/verify`,
    GOTRUE_MAILER_URLPATHS_INVITE: `${siteUrl}/auth/v1/verify`,
    GOTRUE_MAILER_URLPATHS_RECOVERY: `${siteUrl}/auth/v1/verify`,
    GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE: `${siteUrl}/auth/v1/verify`,
    GOTRUE_SMTP_HOST: smtp.hostname,
    GOTRUE_SMTP_PORT: smtp.port || (smtp.protocol === "smtps:" ? "465" : "587"),
    GOTRUE_SMTP_USER: decodeURIComponent(smtp.username),
    GOTRUE_SMTP_PASS: decodeURIComponent(smtp.password),
    GOTRUE_SMTP_ADMIN_EMAIL: senderAddress,
    GOTRUE_SMTP_SENDER_NAME: senderName,
    // Auth hands every email to Ziffr, which sends it with the mail server in effect (spec 0025, #198). Auth calls
    // plain http only on localhost or host.docker.internal, so the app answers to that name on a network it shares
    // with Auth alone (compose.yml): the call never leaves the stack. The SMTP settings above are Auth's fallback
    // only should the hook be switched off.
    GOTRUE_HOOK_SEND_EMAIL_ENABLED: "true",
    GOTRUE_HOOK_SEND_EMAIL_URI: "http://host.docker.internal:3000/api/auth/send-email",
    GOTRUE_HOOK_SEND_EMAIL_SECRETS: authHookSecret,
    ...providerEnv,
  },
};

// Shell lines that set each value only when the service was not given it already (.env wins).
const quote = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
for (const [service, values] of Object.entries(files)) {
  writeOwn(`${DIR}/${service}.env`, envFile(values), UID[service]);
}

// PostgREST reads its configuration from this file (its image has no shell).
const conf = {
  "db-uri": `postgresql://authenticator:${encodeURIComponent(restPassword)}@db:5432/postgres`,
  "db-schemas": "public",
  "db-anon-role": "anon",
  "db-max-rows": "1000",
  "jwt-secret": jwtSecret,
  "server-host": "*",
  "server-port": "3000",
};
writeOwn(`${DIR}/postgrest.conf`, Object.entries(conf).map(([k, v]) => `${k} = "${String(v).replace(/["\\]/g, "\\$&")}"`).join("\n") + "\n", UID.rest);

// What the PDF service needs, in a volume of its own: its script (it runs in an image that does not hold Ziffr) and its
// secret, readable by its user alone.
if (pdfOn) {
  const PDF_DIR = env.ZIFFR_PDF_DIR || "/pdf";
  writeAtomic(`${PDF_DIR}/pdf-render.mjs`, readFileSync(new URL("./pdf-render.mjs", import.meta.url), "utf8"), 0o444);
  writeOwn(`${PDF_DIR}/secret`, pdfSecret, UID.pdf);
}

// The settings of Automation in a volume only it reads, and the sites the proxy adds for it. Taken away while off.
const AUTOMATION_DIR = env.ZIFFR_AUTOMATION_DIR || "/automation-conf";
const SITES_DIR = env.ZIFFR_PROXY_SITES_DIR || "/proxy-sites";
const automationFiles = [`${AUTOMATION_DIR}/automation.env`, `${SITES_DIR}/automation.caddy`, `${SITES_DIR}/ca-needed`];
if (automation) {
  writeOwn(automationFiles[0], envFile(automation.env), UID.automation);
  writeAtomic(automationFiles[1], automation.sites, 0o444);
  if (automation.ownAuthority) writeAtomic(automationFiles[2], "", 0o444);
  else rmSync(automationFiles[2], { force: true });
} else {
  for (const file of automationFiles) rmSync(file, { force: true });
}

// Where `migrate` notes that the demo was filled in.
mkdirSync(`${DIR}/state`, { recursive: true });
chownSync(`${DIR}/state`, UID.migrate, UID.migrate);
chmodSync(`${DIR}/state`, 0o700);
// Every service may look up its own file, and list nothing.
chmodSync(DIR, 0o711);
// The settings of before spec 0015's review: one file every service could read.
rmSync(`${DIR}/env`, { force: true });

if (domain && !demoOnly && !set(env.ZIFFR_SMTP_URL)) {
  console.warn(
    "Ziffr: WARNING: a domain is set but no mail server (ZIFFR_SMTP_URL). Sign-in links land in Mailpit, which " +
      "anyone with a shell on this machine can read: set a mail server before anyone else signs in.",
  );
}
console.log(`Ziffr: keys ready; reached at ${siteUrl}; mail through ${smtp.hostname}; demo ${demoOnly ? "only" : demo === "0" ? "off" : "on"}.`);

/** Shell lines that set each value only when the service was not given it already. */
function envFile(values) {
  return Object.entries(values).map(([k, v]) => `[ -n "\${${k}:-}" ] || export ${k}=${quote(v)}`).join("\n") + "\n";
}

/**
 * What the optional Automation needs: its own settings, the app's settings about it, and the proxy's sites for it.
 * The first visitor of a fresh n8n may claim it, so its editor is public only with a domain and an owner account: one
 * set here, or one that already exists (ZIFFR_AUTOMATION_OWNER=exists, checked in Automation's database).
 * ZIFFR_AUTOMATION_PUBLIC=hooks opens only webhooks and forms; the editor is then not public. =none opens nothing to the
 * outside (and refuses the `tunnel` profile): no public site for Automation at all (the editor, webhooks and forms stay on this machine and in the stack).
 * With a domain, webhooks and forms are public in every case (a source system has to reach them); only the editor waits
 * for the owner account. A tunnel or an own reverse proxy goes to the hooks-only port, and ZIFFR_AUTOMATION_WEBHOOK_URL
 * names the address it is reached at.
 * ZIFFR_AUTOMATION_MCP=on switches n8n's MCP server on; unset means off, so an upgrade never switches it on.
 */
function automationSettings() {
  // Automation may call any address and send anything: the opposite of an Installation that must send nothing.
  if (showcaseOnlyOn(env)) fail("Automation cannot run on a Showcase-only Ziffr, which sends nothing: remove it from COMPOSE_PROFILES.");
  const given = (env.ZIFFR_AUTOMATION_DOMAIN ?? "").trim().toLowerCase();
  const host = given || (domain ? `automation.${domain}` : "automation.internal");
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) || host === domain) {
    fail(`ZIFFR_AUTOMATION_DOMAIN must be a host name of its own such as automation.example.com (got "${host}").`);
  }
  if (!domain && given) fail("ZIFFR_AUTOMATION_DOMAIN needs ZIFFR_DOMAIN: without a domain Automation is reached on this machine only.");
  const exposed = (env.ZIFFR_AUTOMATION_PUBLIC ?? "").trim().toLowerCase() || "all";
  if (!["all", "hooks", "none"].includes(exposed)) fail('ZIFFR_AUTOMATION_PUBLIC must be "all" (the default), "hooks" (only webhooks and forms) or "none" (nothing).');
  // none means nothing is reached from outside: a tunnel would be exactly that.
  if (tunnelOn && exposed === "none") {
    fail("ZIFFR_AUTOMATION_PUBLIC=none allows no tunnel: take `tunnel` out of COMPOSE_PROFILES, or set ZIFFR_AUTOMATION_PUBLIC to \"hooks\". " + REMOVE_TUNNEL);
  }
  const port = env.ZIFFR_AUTOMATION_PORT || "5678";
  if (!/^\d{1,5}$/.test(port)) fail("ZIFFR_AUTOMATION_PORT must be a port number.");
  const email = (env.ZIFFR_AUTOMATION_OWNER_EMAIL ?? "").trim();
  const hash = (env.ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH ?? "").trim();
  if (!email !== !hash) fail("Set both ZIFFR_AUTOMATION_OWNER_EMAIL and ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH, or neither.");
  if (hash && !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) {
    fail("ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH is not a bcrypt hash. Keep it in single quotes in .env: it has $ signs.");
  }
  const owner = (env.ZIFFR_AUTOMATION_OWNER ?? "").trim().toLowerCase();
  if (owner && owner !== "exists") fail('ZIFFR_AUTOMATION_OWNER can only be "exists" (Automation already has its owner account), or be left out.');
  const mcp = (env.ZIFFR_AUTOMATION_MCP ?? "").trim().toLowerCase() || "off";
  if (mcp !== "on" && mcp !== "off") fail('ZIFFR_AUTOMATION_MCP must be "on" or "off" (the default).');
  const editorUrl = originOf("ZIFFR_AUTOMATION_EDITOR_URL");
  const editorOpen = Boolean(domain && (hash || owner) && exposed === "all");
  // The tunnel's container may reach this machine's ports, the editor's among them (compose.yml `tunnel-gate`): so the
  // first account is taken before it opens. A hash set here makes that account as n8n starts.
  if (tunnelOn && !hash && !automationHasOwner()) {
    fail(
      "The `tunnel` profile needs Automation's owner account first, and it has none yet, or it cannot be read. Take `tunnel` out of " +
        "COMPOSE_PROFILES, start again and make the account on this machine (or set ZIFFR_AUTOMATION_OWNER_EMAIL and " +
        "ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH), then add `tunnel` again. " + REMOVE_TUNNEL,
    );
  }
  // Refusing here also keeps n8n from starting (compose.yml: it waits for init), so a site the proxy still serves from
  // an earlier start never leads to a fresh, unclaimed one.
  if (editorOpen && !hash && !automationHasOwner()) {
    fail(
      "ZIFFR_AUTOMATION_OWNER=exists, but Automation has no owner account yet, or it cannot be read: the first visitor " +
        "could claim it. Remove the setting, start again, make the account on this machine (or set " +
        "ZIFFR_AUTOMATION_OWNER_EMAIL and ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH), then set it again.",
    );
  }
  // Whatever is not the editor stays closed until there is an owner account, but the webhooks do not wait for it.
  const hooksOnly = Boolean(domain && !editorOpen && exposed !== "none");
  if (hooksOnly && exposed === "all") {
    console.warn(
      `Ziffr: NOTE: only Automation's webhooks and forms are opened at https://${host}: the editor is not, because the first visitor of a ` +
        "fresh one can claim it. Set ZIFFR_AUTOMATION_OWNER_EMAIL and ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH, or ZIFFR_AUTOMATION_OWNER=exists " +
        `if it has its owner account already (docker/README.md, "Automation"). Until then this machine reaches the editor at http://localhost:${port}.`,
    );
  }
  const withPort = httpsPort === "443" ? "" : `:${httpsPort}`;
  // What Ziffr sends to and what a person copies from a webhook; without a domain this name exists inside the stack only.
  // ZIFFR_AUTOMATION_WEBHOOK_URL says it is another one (a tunnel or proxy of your own in front of the hooks-only port).
  const tunnelDomain = tunnelOn ? (env.NGROK_DOMAIN ?? "").trim().toLowerCase() : "";
  if (tunnelDomain && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(tunnelDomain)) {
    fail("NGROK_DOMAIN must be a host name alone, such as name.ngrok-free.app, without https:// or a path.");
  }
  // An address set by hand wins over the tunnel's.
  const given_hooks = originOf("ZIFFR_AUTOMATION_WEBHOOK_URL", { httpsOnly: true }) || (tunnelDomain ? `https://${tunnelDomain}` : "");
  const hooks = given_hooks || `https://${host}${domain ? withPort : ""}`;
  const hooksPort = env.ZIFFR_AUTOMATION_HOOKS_PORT || "5680";
  if (!/^\d{1,5}$/.test(hooksPort)) fail("ZIFFR_AUTOMATION_HOOKS_PORT must be a port number.");
  // Where a source system calls from outside, when such an address exists; "" without a domain or a tunnel.
  const publicHooks = given_hooks || (domain && exposed !== "none" ? hooks : "");
  console.log(
    publicHooks
      ? `Ziffr: Automation's webhooks are reached at ${publicHooks}/webhook/<path> (paste that into the source system).`
      : `Ziffr: Automation's webhooks have no public address. A tunnel or proxy of your own goes to http://127.0.0.1:${hooksPort} (webhooks and forms only); set ZIFFR_AUTOMATION_WEBHOOK_URL to its https address.`,
  );
  // An upgrade opens these too, so it is said at every start.
  if (domain && exposed !== "none") {
    console.warn(
      `Ziffr: NOTE: every Automation webhook and form is PUBLIC at https://${host}, also ones you made earlier that ask for no login: ` +
        "anyone who knows the address can run them. To switch this off set ZIFFR_AUTOMATION_PUBLIC=none and run `docker compose up -d`.",
    );
  }
  const url = editorUrl || (editorOpen ? `https://${host}${withPort}` : `http://localhost:${port}`);
  const own = /(^|\.)(localhost|local|internal|home\.arpa)$/;
  const ownAuthority = own.test(host) || own.test(domain);
  const trust = ownAuthority ? { NODE_EXTRA_CA_CERTS: "/ca/root.crt" } : {};
  const operators = (env.ZIFFR_WEBHOOK_PRIVATE_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  // Webhooks and forms only, 404 for the rest (the editor, n8n's API and its set-up of the first account).
  const hooksSite = (address) =>
    `${address} {\n\t@hooks path /webhook/* /webhook-waiting/* /form/* /form-waiting/*\n\thandle @hooks {\n\t\treverse_proxy automation:5678\n\t}\n\thandle {\n\t\trespond 404\n\t}\n}`;
  // Port 8443 is published nowhere: the sites on it are for the stack's own networks. The first is the way Ziffr's
  // Webhooks take, so it opens no more than they need.
  // http://:8678 is published on this machine only (compose.yml `automation-gate`): the way for a tunnel or own proxy of yours, never the editor.
  const sites = [hooksSite(`https://${host}:8443`), hooksSite("http://:8678")];
  // The tunnel has a port of its own, served only while it is on: a tunnel container left running reaches nothing.
  if (tunnelOn) sites.push(hooksSite("http://:8679"));
  // The owner account is never claimed from outside, also not after `n8n user-management:reset`: only on this machine,
  // through n8n's own port. Caddy compares paths without regard to case, decoded and with slashes merged.
  if (editorOpen) sites.push(`https://${host} {\n\trespond /rest/owner/setup* 404\n\treverse_proxy automation:5678\n}`);
  if (hooksOnly) sites.push(hooksSite(`https://${host}`));
  // With another HTTPS port than 443, Automation reaches Ziffr at the same address as anyone outside, port included:
  // an address without it would, from an n8n outside the stack, hand a Feed Key to whatever answers on 443. So the
  // proxy answers on that port inside the stack too (only its own 443 is published there).
  if (domain && withPort) {
    if (!/^\d{1,5}$/.test(httpsPort) || httpsPort === "80" || httpsPort === "8000") {
      fail(`With Automation and a domain, ZIFFR_HTTPS_PORT cannot be "${httpsPort}": use 443 or another free number, not 80 or 8000.`);
    }
    sites.push(`https://${domain}:${httpsPort} {\n\timport ziffr\n}`);
  }
  if (!domain) sites.push("https://ziffr.internal:8443 {\n\timport ziffr\n}");
  return {
    ownAuthority,
    sites: sites.join("\n") + "\n",
    app: {
      ZIFFR_AUTOMATION_URL: url,
      // The developer stack's port for webhooks on this machine, which the Start-up page names. No secret.
      ZIFFR_AUTOMATION_HOOKS_PORT: hooksPort,
      // For the Start-up page (ticket #3821): whether there is an owner account and whether n8n's MCP server is on. No secret.
      ...(hash || owner === "exists" ? { ZIFFR_STARTUP_N8N_ACCOUNT: "1" } : {}),
      ...(mcp === "on" ? { ZIFFR_STARTUP_N8N_MCP: "1" } : {}),
      // The base of the webhook addresses a source system can call, written into what is downloaded; "" when there is none.
      ZIFFR_AUTOMATION_WEBHOOK_URL: publicHooks,
      // Where Automation reaches Ziffr: written into what is downloaded for it, nothing else.
      ZIFFR_AUTOMATION_ZIFFR_URL: domain ? `https://${domain}${withPort}` : "https://ziffr.internal:8443",
      ZIFFR_WEBHOOK_PRIVATE_HOSTS: [...new Set([...operators, host])].join(","),
      ...trust,
    },
    env: {
      N8N_ENCRYPTION_KEY: kept.automationKey,
      WEBHOOK_URL: `${hooks}/`,
      N8N_EDITOR_BASE_URL: url,
      N8N_PROXY_HOPS: "1",
      // The Feed templates check a signature (Stripe, Shopify, Airtable, Attio) with this one built-in module.
      NODE_FUNCTION_ALLOW_BUILTIN: "crypto",
      // The MCP server at /mcp-server/http, for the owner's assistant (spec 0142): switched here (ZIFFR_AUTOMATION_MCP),
      // not in the editor. Its token can build, publish and run workflows with the stored credentials, so it is off unless
      // asked for. Where the editor is not published, the proxy keeps it closed like the editor.
      N8N_MCP_MANAGED_BY_ENV: "true",
      N8N_MCP_ACCESS_ENABLED: mcp === "on" ? "true" : "false",
      N8N_SECURE_COOKIE: editorOpen || url.startsWith("https:") ? "true" : "false",
      // Nothing is reported to n8n or fetched from it on its own.
      N8N_DIAGNOSTICS_ENABLED: "false",
      N8N_VERSION_NOTIFICATIONS_ENABLED: "false",
      N8N_VERSION_NOTIFICATIONS_WHATS_NEW_ENABLED: "false",
      N8N_TEMPLATES_ENABLED: "false",
      N8N_PERSONALIZATION_ENABLED: "false",
      N8N_DYNAMIC_BANNERS_ENABLED: "false",
      N8N_HIRING_BANNER_ENABLED: "false",
      EXTERNAL_FRONTEND_HOOKS_URLS: "",
      N8N_DIAGNOSTICS_CONFIG_FRONTEND: "",
      N8N_DIAGNOSTICS_CONFIG_BACKEND: "",
      ...(hash
        ? { N8N_INSTANCE_OWNER_MANAGED_BY_ENV: "true", N8N_INSTANCE_OWNER_EMAIL: email, N8N_INSTANCE_OWNER_PASSWORD_HASH: hash, N8N_INSTANCE_OWNER_FIRST_NAME: "Owner", N8N_INSTANCE_OWNER_LAST_NAME: "Ziffr" }
        : {}),
      ...trust,
    },
  };
}

/** An address setting of Automation as an origin ("" while unset): no credentials, path, query or fragment, which would end up in links. */
function originOf(name, { httpsOnly = false } = {}) {
  const given = (env[name] ?? "").trim();
  if (!given) return "";
  const shape = httpsOnly ? /^https:\/\/[^/?#@\\\s]+\/?$/i : /^https?:\/\/[^/?#@\\\s]+\/?$/i;
  if (shape.test(given) && URL.canParse(given)) return new URL(given).origin;
  // The value is not echoed: it may hold a password.
  fail(`${name} must be ${httpsOnly ? "an https" : "an http or https"} address such as https://automation.internal.example:8443, without user name, password or path.`);
}

/**
 * Whether Automation has a claimed owner account, asked as n8n itself asks: its settings row stays "set up" after
 * `n8n user-management:reset`, which empties the account. n8n may be running, so a copy is read (the volume is mounted
 * read-only). No database, or one that cannot be read, counts as no account.
 */
function automationHasOwner() {
  const from = env.ZIFFR_AUTOMATION_DATA_DIR || "/automation-data";
  if (!existsSync(`${from}/database.sqlite`)) return false;
  const copy = mkdtempSync(`${tmpdir()}/ziffr-n8n-`);
  try {
    for (const name of ["database.sqlite", "database.sqlite-wal"]) {
      if (existsSync(`${from}/${name}`)) cpSync(`${from}/${name}`, `${copy}/${name}`);
    }
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
    const db = new DatabaseSync(`${copy}/database.sqlite`);
    try {
      const claimed = `select 1 from "user" where "roleSlug" = 'global:owner' and kind = 'person' and ("lastActiveAt" is not null or password is not null) limit 1`;
      return db.prepare(claimed).get() !== undefined;
    } finally {
      db.close();
    }
  } catch (error) {
    console.warn(`Ziffr: Automation's database could not be read (${error.message}).`);
    return false;
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** Writes a file only `uid` can read, in one step, so no service ever reads half of it. */
function writeOwn(file, text, uid) {
  writeFileSync(`${file}.tmp`, text, { mode: 0o400 });
  chownSync(`${file}.tmp`, uid, uid);
  renameSync(`${file}.tmp`, file);
}

function writeAtomic(file, text, mode) {
  writeFileSync(`${file}.tmp`, text, { mode });
  renameSync(`${file}.tmp`, file);
}

function fail(message) {
  console.error(`Ziffr: ${message}`);
  process.exit(1);
}
