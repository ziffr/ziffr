// Brings an Installation's database up to this version (spec 0015, ADR 0008), on every start of Docker Compose, after
// Auth made its schema and before the app starts. Migrations are applied by the Supabase CLI (`supabase db push`),
// the same command and the same history table as with a Supabase project of one's own, so an Installation can move
// between the two. Migrations only add (AGENTS.md), so the app of the version before keeps working meanwhile.
// The first time, and after an upgrade that changes the demo's seed, it also fills in the demo's made-up company,
// also with ZIFFR_DEMO=0 (closed to visitors, it is what Practice Workspaces are copied from), except where only
// Showcases live.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { currentSeed, demoNeedsFilling, markerText } from "./demo-seed.mjs";
import { INITIAL_NAME, organisationAction } from "./organisation-name.mjs";
import { showcaseOnlyOn } from "./showcase-only.mjs";

const env = process.env;
const DIR = env.ZIFFR_KEYS_DIR || "/keys";

// The CLI writes notes beside the migrations; this service's user owns nothing in /app, so it works on a copy.
const work = "/tmp/ziffr-migrate";
cpSync("/app/supabase", `${work}/supabase`, { recursive: true });
const push = spawnSync("supabase", ["db", "push", "--db-url", env.ZIFFR_DB_URL, "--include-all", "--yes"], {
  cwd: work,
  stdio: ["ignore", "inherit", "inherit"],
  env: { ...env, HOME: work, SUPABASE_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1" },
});
if (push.status !== 0) {
  console.error("Ziffr: the migrations could not be applied; the app does not start on a database it does not fit.");
  process.exit(push.status ?? 1);
}

const demoDone = `${DIR}/state/demo-filled`;
const seed = currentSeed("/app/supabase/migrations");
const marker = existsSync(demoDone) ? readFileSync(demoDone, "utf8") : null;
if ((env.ZIFFR_DEMO !== "0" || !showcaseOnlyOn(env)) && demoNeedsFilling(marker, seed)) {
  // Through PostgREST with the service role, as the nightly job does: demo_reset is granted to nothing else.
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/demo_reset`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ min_gap: "0 seconds" }),
  });
  // Pinned dashboards (#764) and the finished period of the monthly close (spec 0045) have a seed function each; a failure
  // only leaves the sidebar without the pins, or the close without its example.
  const seedFunction = (name) => fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" },
    body: "{}",
  }).catch(() => null);
  // The three years of history come first: what is seeded after it reads the values (#987).
  const history = res.ok ? await seedFunction("prototype_seed_history") : null;
  const pins = res.ok ? await seedFunction("prototype_seed_pins") : null;
  const close = res.ok ? await seedFunction("prototype_seed_close") : null;
  const filledIn = res.ok ? await seedFunction("prototype_seed_fill_in") : null;
  // How each of the demo's Metrics is calculated (spec 0060), after the Metrics the history adds.
  const notes = res.ok ? await seedFunction("prototype_seed_calculation_notes") : null;
  // The demo's Tags and what each Metric is for (#742), after the Metrics the history adds.
  const words = res.ok ? await seedFunction("prototype_seed_metric_words") : null;
  // The demo's Ratings and its dashboard "Goals" (#3386), after the people the history seeds.
  const goals = res.ok ? await seedFunction("prototype_seed_goals") : null;
  // Sections on the demo's dashboards, once they exist.
  if (res.ok) await seedFunction("prototype_seed_sections");
  // The demo Owner's pins on Home, after the Metrics and Ratings they name.
  if (res.ok) await seedFunction("prototype_seed_home_pins");
  // An introduction on every demo dashboard, after the dashboards exist.
  const intros = res.ok ? await seedFunction("prototype_seed_dashboard_intros") : null;
  // A Thread on every Metric and a Task on about half of them, after the Metrics exist.
  const threads = res.ok ? await seedFunction("prototype_seed_metric_threads") : null;
  // A few Value Notes where the demo's charts move, after the values they sit on.
  if (res.ok) await seedFunction("prototype_seed_value_notes");
  // The Calm look on the top-row number cards, after the dashboards exist.
  if (res.ok) await seedFunction("prototype_seed_calm_cards");
  // A few Alerts of the made-up people, some fired, their levels read from the values; nothing is sent.
  if (res.ok) await seedFunction("prototype_seed_alerts");
  // Last, so it sees everything seeded above (spec 0051).
  const showcase = res.ok ? await seedFunction("prototype_seed_showcase") : null;
  if (res.ok && !showcase?.ok) console.error("Ziffr: the demo's showcase could not be seeded.");
  if (res.ok && !history?.ok) console.error("Ziffr: the demo's three years of history could not be seeded.");
  if (res.ok && !pins?.ok) console.error("Ziffr: the demo's pinned dashboards could not be seeded.");
  if (res.ok && !close?.ok) console.error("Ziffr: the demo's finished period could not be seeded.");
  if (res.ok && !filledIn?.ok) console.error("Ziffr: the demo's Filled-in Values could not be seeded.");
  if (res.ok && !notes?.ok) console.error("Ziffr: how the demo's Metrics are calculated could not be seeded.");
  if (res.ok && !words?.ok) console.error("Ziffr: the demo's Tags could not be seeded.");
  if (res.ok && !goals?.ok) console.error("Ziffr: the demo's Goals could not be seeded.");
  if (res.ok && !intros?.ok) console.error("Ziffr: the demo's dashboard introductions could not be seeded.");
  if (res.ok && !threads?.ok) console.error("Ziffr: the demo's Threads and Tasks could not be seeded.");
  if (!res.ok) {
    // The demo is not worth stopping the Installation for; the next start tries again, as does the nightly job.
    console.error(`Ziffr: the demo could not be filled in (${res.status}): ${(await res.text()).slice(0, 300)}`);
  } else {
    writeFileSync(demoDone, markerText(seed));
    console.log("Ziffr: the demo is filled in.");
  }
}

// The Organisation's name (#2119): the migration calls the implicit Organisation "Installation"; init passes the name the
// installer asked for (or "My organisation" on a fresh Installation). Only an Organisation still called "Installation" is
// renamed, so a later rename in the app is never overwritten and a second start changes nothing. It lives in the same
// Organisation as the demo's Workspace; only its name changes. Through PostgREST with the service role, as above.
const wantedName = (env.ZIFFR_ORGANISATION_NAME ?? "").trim();
if (wantedName) {
  const headers = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" };
  try {
    const list = await fetch(`${env.SUPABASE_URL}/rest/v1/organisations?implicit=eq.true&select=id,name&order=created_at.asc,id.asc&limit=1`, { headers });
    if (!list.ok) throw new Error(`list ${list.status}`);
    const action = organisationAction(await list.json(), wantedName);
    let res = null;
    if (action.kind === "rename") {
      // The name filter makes the rename conditional in the database itself: a rename made meanwhile is kept.
      res = await fetch(`${env.SUPABASE_URL}/rest/v1/organisations?id=eq.${encodeURIComponent(action.id)}&name=eq.${INITIAL_NAME}`, { method: "PATCH", headers, body: JSON.stringify({ name: wantedName }) });
    } else if (action.kind === "insert") {
      // Without the demo there is no Workspace yet, so no implicit Organisation; a new Workspace joins the oldest one.
      res = await fetch(`${env.SUPABASE_URL}/rest/v1/organisations`, { method: "POST", headers, body: JSON.stringify({ name: wantedName, implicit: true }) });
    }
    if (res && !res.ok) throw new Error(`write ${res.status}`);
    if (res) console.log("Ziffr: the organisation is named.");
  } catch (error) {
    // Not worth stopping the Installation for; the Installation Admin can rename it in Settings, and the next start tries again.
    console.error(`Ziffr: the organisation could not be named (${error instanceof Error ? error.message : "unknown"}).`);
  }
}
console.log("Ziffr: the database is up to date.");
