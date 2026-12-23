// Checking a Set-up File against the real database (spec 0135, #3609; GLOSSARY: Set-up File, Contact, Access Key): the
// spec's example passes, each kind of mistake is reported with its path, nothing is written, and who is refused.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { db } from "./db";
import { checkSetup } from "./setup-check";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;

async function space() {
  const w = await workspace("Setup");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner", { email: address("owner") });
  return { ...w, owner, by: w.actor(owner) };
}

const TABLES = ["metrics", "dashboards", "decks", "workflows", "tokens", "contacts", "memberships", "invitations", "shares", "groups", "pack_installs", "pack_setups", "catalog_metrics", "team_templates"];
async function counts(ws: string) {
  return Object.fromEntries(await Promise.all(TABLES.map(async (t) => {
    const { count, error } = await db().from(t).select("*", { count: "exact", head: true }).eq("workspace_id", ws);
    if (error) throw new Error(`${t}: ${error.message}`);
    return [t, count ?? 0] as const;
  })));
}

const KIT = {
  format: "ziffr.pack/3", id: "test/sites", version: "1.0.0", name: "Sites", summary: "Visits per site.", author: { name: "Test" }, license: "MIT",
  repeats: [{ key: "site", name: "Site", question: "Which sites do you have?" }],
  positions: [{ key: "manager", name: "Site manager", people: "one", per: "site" }],
  contents: { metrics: [{ key: "visits", per: "site", submitters: ["manager"], metric: { format: "ziffr.metric/1", name: "Visits", period: "month", aggregation: "sum", polarity: "higher" } }], workflows: [{ key: "monthly", template: { format: "ziffr.workflow-template/1", name: "Month", description: "Due on the fifth working day.", dueWorkingDays: 5, steps: [{ type: "remind", daysBefore: 1 }] } }] },
};

/** The example of spec 0135, with a Starter Kit that fits it. */
function example(maria = address("maria"), ben = address("ben")) {
  return {
    format: "ziffr.setup/1",
    workspace: { timeZone: "Europe/Berlin", weekStart: "monday", yearStartMonth: 1, askingHour: 9 },
    kit: { file: KIT as Record<string, unknown> },
    people: [
      { key: "maria", name: "Maria", email: maria, as: "member" },
      { key: "ben", name: "Ben", email: ben, as: "contact" },
    ],
    choices: { lines: [{ repeat: "site", name: "Berlin", person: "maria" }, { repeat: "site", name: "Hamburg", person: "ben" }] },
    groups: [{ name: "Site managers", people: ["maria", "ben"] }],
    history: [{ metric: "visits", line: "Berlin", period: "2025-11-30", value: 412 }],
    shares: [{ metric: "visits", with: "Site managers", as: "viewer" }],
  };
}

describe("checkSetup", () => {
  it("passes the example of the spec, says what it would make, and writes nothing", async () => {
    const s = await space();
    const before = await counts(s.id);
    const res = await checkSetup(s.by, example());
    expect(res.problems).toEqual([]);
    expect(res.limits).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.will_make.map((t) => `${t.kind} ${t.name}`)).toEqual(["metric Visits, Berlin", "metric Visits, Hamburg", "workflow Month", "invitation Maria", "contact Ben", "group Site managers"]);
    expect(res.permissions).toEqual([]);
    expect(res.rounds.voice.map((r) => r.what)).toEqual(["Settings", "Metrics 1 to 2, with their dashboard and Workflow", "Contacts", "Past values, targets and Projections", "Invitations"]);
    expect(res.rounds.screen_only.map((r) => r.path)).toEqual(["groups", "shares[0]"]);
    expect(await counts(s.id)).toEqual(before);
  });

  it("names each kind of mistake with its path, and reports a Metric of the same name", async () => {
    const s = await space();
    const there = await s.metric(s.owner, { name: "Revenue" });
    const contactAddress = address("here");
    await s.contact({ email: contactAddress });
    const before = await counts(s.id);
    const paths = async (file: unknown) => (await checkSetup(s.by, file)).problems.map((p) => p.path);

    expect(await paths({ format: "ziffr.setup/1", more: 1 })).toEqual(["more"]);
    expect(await paths({ format: "ziffr.setup/1", kit: { file: { ...KIT, extra: true } } })).toEqual(["kit.file.extra"]);
    expect(await paths({ format: "ziffr.setup/1", kit: { ref: { included: "ziffr/none" } } })).toEqual(["kit.ref"]);
    expect(await paths({ format: "ziffr.setup/1", kit: { ref: { install: 999999999 } } })).toEqual(["kit.ref"]);
    expect(await paths({ format: "ziffr.setup/1", kit: { file: KIT } })).toEqual(["choices.lines"]);
    expect(await paths({ ...example(), choices: { lines: [{ repeat: "shop", name: "X" }] }, history: [] })).toContain("choices.lines[0].repeat");
    expect(await paths({ format: "ziffr.setup/1", history: [{ metric: "nothing", period: "2025-01-31", value: 1 }], home: { dashboard: "1" } })).toEqual(["history[0].metric", "home.dashboard"]);
    expect(await paths({ format: "ziffr.setup/1", metrics: [{ key: "margin", name: "Margin", formula: "{nope} * 2" }] })).toEqual(["metrics[0].formula"]);

    const same = { format: "ziffr.setup/1", metrics: [{ key: "rev", name: "revenue" }] };
    const reported = await checkSetup(s.by, same);
    expect(reported.problems.map((p) => p.path)).toEqual(["metrics[0]"]);
    expect(reported.exists_already).toEqual([{ path: "metrics[0]", kind: "metric", name: "Revenue", slug: there.slug }]);
    expect(reported.will_make).toEqual([]);
    expect((await checkSetup(s.by, { ...same, existing: [{ metric: "rev", use: there.slug }] })).ok).toBe(true);
    expect((await checkSetup(s.by, { ...same, existing: [{ metric: "rev", make: true }] })).will_make.map((t) => t.name)).toEqual(["revenue"]);

    // Someone here already is said by the file's words only.
    const known = await checkSetup(s.by, { format: "ziffr.setup/1", people: [{ key: "a", name: "A. Person", email: contactAddress, as: "contact" }] });
    expect(known.exists_already).toEqual([{ path: "people[0]", kind: "person", name: "A. Person" }]);
    expect(JSON.stringify(known)).not.toMatch(/Contact /);
    expect(await counts(s.id)).toEqual(before);
  });

  it("looks only in this Workspace and at what the person sees", async () => {
    const s = await space();
    const other = await space();
    const theirs = await other.metric(other.owner, { name: "Elsewhere" });
    const admin = await s.person("admin");
    const hidden = await s.metric(s.owner, { name: "Hidden" });
    const res = await checkSetup(s.actor(admin, "admin"), {
      format: "ziffr.setup/1", metrics: [{ key: "h", name: "Hidden" }],
      history: [{ metric: theirs.slug, period: "2025-01-31", value: 1 }, { metric: hidden.slug, period: "2025-01-31", value: 1 }],
    });
    expect(res.problems.map((p) => p.path)).toEqual(["history[0].metric", "history[1].metric"]);
    expect(res.exists_already).toEqual([]);
  });

  it("is for Owners and Admins, never the demo, and a key that may read Metrics", async () => {
    const s = await space();
    const member = await s.person("member");
    const guest = await s.person("guest");
    const file = example();
    await expect(checkSetup(s.actor(member, "member"), file)).rejects.toThrow(Forbidden);
    await expect(checkSetup(s.actor(guest, "guest"), file)).rejects.toThrow(Forbidden);
    await expect(checkSetup({ ...s.by, workspaceId: DEMO_WORKSPACE_ID }, file)).rejects.toThrow();
    const key = (scopes: Scope[], personId = s.owner): KeyActor => ({ ...s.actor(personId), key: { id: randomUUID(), scopes } });
    await expect(checkSetup(key([]), file)).rejects.toThrow(Forbidden);
    await expect(checkSetup({ ...key(["metrics:read"]), role: "member" }, file)).rejects.toThrow(Forbidden);
    const res = await checkSetup(key(["metrics:read"]), file);
    expect(res.ok).toBe(true);
    expect(res.permissions.map((p) => p.scope)).toEqual(["metrics:write", "workflows:write", "values:submit"]);
  });
});
