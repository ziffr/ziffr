// The operator's command for Showcase Partners and Showcase Keys (spec 0101 ticket 13, first part), run on the server:
//   docker compose exec app node docker/showcase-admin.mjs partner create <slug> <name...> --admin <address> [--max <n>]
//   docker compose exec app node docker/showcase-admin.mjs partner list | suspend <slug> | restore <slug>
//   docker compose exec app node docker/showcase-admin.mjs partner record <slug> on|off    (keep proposed against built key numbers; off until on)
//   docker compose exec app node docker/showcase-admin.mjs key make --partner <slug> --person <address> --name <name> [--scopes read,build,words] [--days <n>] [--showcase <name>]
//   docker compose exec app node docker/showcase-admin.mjs key list <slug> | revoke <prefix>
// It calls the app's own job route with the job secret the app already holds (as docker/clock.mjs does) and holds no key of its own.
// A new key's secret is printed once, to stdout, and nowhere else: no file, no log line. A failure prints the server's plain words.
import { pathToFileURL } from "node:url";

const APP = () => process.env.ZIFFR_APP_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const SCOPES = { read: "showcase:read", build: "showcase:build", words: "showcase:words" };

/** Splits arguments into words and `--flag value` pairs. A flag with no value or a repeated one is an error. */
export function parseArgs(argv) {
  const words = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { words.push(a); continue; }
    const name = a.slice(2);
    const value = argv[i + 1];
    if (!name || value === undefined || value.startsWith("--")) throw new Error(`--${name} needs a value.`);
    if (name in flags) throw new Error(`--${name} was given twice.`);
    flags[name] = value;
    i++;
  }
  return { words, flags };
}

const whole = (v, what) => {
  if (!/^\d{1,4}$/.test(String(v))) throw new Error(`${what} must be a whole number.`);
  return Number(v);
};

/** Turns arguments into the request body of the route, or throws a plain sentence. */
export function toRequest(argv) {
  const { words, flags } = parseArgs(argv);
  const [group, action, ...rest] = words;
  const known = (allowed) => { for (const f of Object.keys(flags)) if (!allowed.includes(f)) throw new Error(`Unknown option --${f}.`); };
  if (group === "partner" && action === "create") {
    known(["admin", "max"]);
    const [slug, ...name] = rest;
    if (!slug || !name.length) throw new Error("Use: partner create <slug> <name...> --admin <address>");
    return { command: "partner.create", slug, name: name.join(" "), admin: flags.admin, max: flags.max === undefined ? undefined : whole(flags.max, "--max") };
  }
  if (group === "partner" && action === "list") { known([]); return { command: "partner.list" }; }
  if (group === "partner" && (action === "suspend" || action === "restore") && rest.length === 1) { known([]); return { command: `partner.${action}`, slug: rest[0] }; }
  if (group === "partner" && action === "record") {
    if (rest.length !== 2 || (rest[1] !== "on" && rest[1] !== "off")) throw new Error("Use: partner record <slug> on|off");
    known([]);
    return { command: "partner.record", slug: rest[0], on: rest[1] === "on" };
  }
  if (group === "key" && action === "make" && rest.length === 0) {
    known(["partner", "person", "name", "scopes", "days", "showcase"]);
    if (!flags.person || !flags.name) throw new Error("Use: key make --partner <slug> --person <address> --name <name>");
    const scopes = flags.scopes === undefined ? undefined : flags.scopes.split(",").map((s) => SCOPES[s.trim()] ?? s.trim());
    return { command: "key.make", partner: flags.partner, person: flags.person, name: flags.name, scopes, days: flags.days === undefined ? undefined : whole(flags.days, "--days"), showcase: flags.showcase };
  }
  if (group === "key" && action === "list" && rest.length === 1) { known([]); return { command: "key.list", partner: rest[0] }; }
  if (group === "key" && action === "revoke" && rest.length === 1) {
    // Only the prefix: a whole key typed here is refused, never cut down to its first characters.
    const m = /^(?:zsk_)?([0-9a-f]{12})$/.exec(rest[0]);
    if (!m) throw new Error("Give the key's prefix: zsk_ and 12 hex characters, as `key list` shows it.");
    known([]);
    return { command: "key.revoke", prefix: m[1] };
  }
  throw new Error("Use: partner create|list|suspend|restore|record, or key make|list|revoke. See the comment at the top of docker/showcase-admin.mjs.");
}

/** Words for what the route answered, with a new key's secret on a line of its own. */
export function show(body) {
  const out = [];
  if (body.partner) out.push(`Partner ${body.partner.slug} (${body.partner.name}), ${body.partner.status}, up to ${body.partner.maxShowcases} Showcases.`);
  for (const p of body.partners ?? []) out.push(`${p.slug}\t${p.status}\t${p.showcases}/${p.maxShowcases} Showcases\t${p.name}`);
  for (const k of body.keys ?? []) out.push(`zsk_${k.prefix}\t${k.revoked ? "revoked" : `expires ${k.expiresAt.slice(0, 10)}`}\t${k.scopes.join(",")}\t${k.name}`);
  if (body.key) out.push(`Key ${body.key.prefix}, expires ${body.key.expiresAt.slice(0, 10)}. Copy it now: it is shown once and nowhere kept.`, body.key.secret);
  if (body.ok) out.push("Done.");
  return out.join("\n");
}

async function main() {
  const secret = process.env.ZIFFR_JOB_SECRET;
  if (!secret || secret.length < 32) throw new Error("ZIFFR_JOB_SECRET is missing or shorter than 32 characters; run this inside the app container.");
  const request = toRequest(process.argv.slice(2));
  const res = await fetch(`${APP()}/api/jobs/showcase-admin`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 404) throw new Error("The app does not answer this: are Showcases switched on (ZIFFR_SHOWCASES) and the job secret the app's own?");
  let body = null;
  try { body = await res.json(); } catch { /* handled below */ }
  if (!res.ok || !body) throw new Error(body?.error ?? `The app answered ${res.status}.`);
  console.log(show(body));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : "Failed."); process.exit(1); });
}
