// Checking a Set-up File against the real database (spec 0135, #3609; GLOSSARY: Set-up File, Contact, Access Key): the
// spec's example passes, each kind of mistake is reported with its path, nothing is written, and who is refused.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { db } from "./db";
import { STARTER_THEME } from "./standard-themes";
import { setCloudOrganisationPool } from "./organisation-pool";
import { checkSetup } from "./setup-check";
import { DEMO_WORKSPACE_ID } from "./team";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";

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
    history: [{ metric: "visits", line: "Berlin", period: "2025-11-01", value: 412 }],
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
    expect(await paths({ format: "ziffr.setup/1", history: [{ metric: "nothing", period: "2025-01-01", value: 1 }], home: { dashboard: "1" } })).toEqual(["history[0].metric", "home.dashboard"]);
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

  it("names each Workflow of the Starter Kit that is not used: a problem in the file's own Kit", async () => {
    const s = await space();
    const [first] = KIT.contents.workflows;
    const flow = (key: string, name: string, per?: string) => ({ key, ...(per ? { per } : {}), template: { ...first!.template, name } });
    const kit = { ...KIT, contents: { ...KIT.contents, workflows: [flow("monthly", "Month"), flow("second", "Second"), flow("site-one", "Site one", "site"), flow("site-two", "Site two", "site")] } };
    const res = await checkSetup(s.by, { ...example(), kit: { file: kit } });
    expect(res.problems).toEqual([
      { path: "kit.file.contents.workflows[1]", message: "The Workflow “Second” is not used: a set-up uses one Workflow for the Metrics outside Repeats, and that is “Month”." },
      { path: "kit.file.contents.workflows[3]", message: "The Workflow “Site two” is not used: a set-up uses one Workflow for the Repeat “Site”, and that is “Site one”." },
    ]);
    expect(res.notes).toEqual([]);
  });

  it("reports a past value, target or Projection that does not name its period's first day", async () => {
    const s = await space();
    const there = await s.metric(s.owner, { name: "Revenue", period: "quarter" });
    const at = (period: string, metric = there.slug) => [{ metric, period, value: 1 }];
    const file = {
      format: "ziffr.setup/1",
      metrics: [{ key: "week", name: "Calls", period: "week" }],
      // 2025-01-06 is a Monday; a week starts on Monday also where the Workspace's week starts on Sunday.
      history: [...at("2025-01-05", "week"), ...at("2025-01-01")],
      targets: at("2025-04-30"),
      projections: at("2099-01-14", "week"),
    };
    const res = await checkSetup(s.by, file);
    expect(res.problems).toEqual([
      { path: "history[0].period", message: "2025-01-05 is not the first day of its week: write 2024-12-30." },
      { path: "targets[0].period", message: "2025-04-30 is not the first day of its quarter: write 2025-04-01." },
      { path: "projections[0].period", message: "2099-01-14 is not the first day of its week: write 2099-01-12." },
    ]);
    // The business year the file sets counts.
    const moved = await checkSetup(s.by, { format: "ziffr.setup/1", workspace: { yearStartMonth: 2 }, targets: at("2025-04-01") });
    expect(moved.problems).toEqual([{ path: "targets[0].period", message: "2025-04-01 is not the first day of its quarter: write 2025-02-01." }]);
  });

  it("refuses the days of a target or Projection that entry refuses", async () => {
    const s = await space();
    const there = await s.metric(s.owner, { name: "Revenue", period: "month" });
    const at = (period: string) => ({ metric: there.slug, period, value: 1 });
    const res = await checkSetup(s.by, { format: "ziffr.setup/1", targets: [at("1899-12-01"), at("2200-01-01"), at("2020-01-01")], projections: [at("2020-01-01"), at("2200-01-01"), at("2199-12-01")] });
    expect(res.problems).toEqual([
      { path: "targets[0].period", message: "1899-12-01 is not between 1900 and 2199." },
      { path: "targets[1].period", message: "2200-01-01 is not between 1900 and 2199." },
      { path: "projections[0].period", message: "2020-01-01 is over: a Projection is for the current period or a later one." },
      { path: "projections[1].period", message: "2200-01-01 is not between 1900 and 2199." },
    ]);
  });

  it("names each dashboard of the Starter Kit that is not made: a problem in the file's own Kit", async () => {
    const s = await space();
    const board = (key: string, name: string, suggests: string | undefined) => ({ key, template: { format: "ziffr.dashboard-template/1", name, slots: [{ label: "Visits", ...(suggests ? { suggests } : {}), multiple: true }], widgets: [{ view: "number", slots: [0], x: 0, y: 0, w: 6, h: 4 }] } });
    const kit = { ...KIT, contents: { ...KIT.contents, dashboards: [board("one", "One", "visits"), board("two", "Two", "visits"), board("three", "Three", undefined)] } };
    const res = await checkSetup(s.by, { ...example(), kit: { file: kit } });
    expect(res.problems).toEqual([
      { path: "kit.file.contents.dashboards[1]", message: "The dashboard “Two” is not made: a set-up makes one dashboard for the Metrics outside Repeats, and that is “One”." },
      { path: "kit.file.contents.dashboards[2]", message: "The dashboard “Three” is not made: its Slots take Metrics this set-up does not make." },
    ]);
  });

  it("says only the file's name for someone matched by address, in every answer", async () => {
    const s = await space();
    const [guest, known] = [address("guest"), address("known")];
    const guestId = await s.person("guest", { email: guest });
    const contactId = await s.contact({ email: known });
    const kit = {
      ...KIT,
      positions: [...KIT.positions, { key: "deputy", name: "Deputy", people: "one" }],
      contents: { ...KIT.contents, metrics: [{ ...KIT.contents.metrics[0], standIn: "deputy" }] },
    };
    const res = await checkSetup(s.by, {
      format: "ziffr.setup/1", kit: { file: kit },
      people: [{ key: "g", name: "Filed Gil", email: guest, as: "guest" }, { key: "c", name: "Filed Cleo", email: known, as: "contact" }],
      choices: { lines: [{ repeat: "site", person: "c" }, { repeat: "site", name: "Second", person: "c" }], who: [{ position: "deputy", person: "g" }] },
    });
    const said = res.problems.map((p) => p.message);
    expect(res.will_make.map((t) => t.name)).toContain("Visits, Filed Cleo");
    expect(said).toContain("Filed Gil cannot be Deputy.");
    expect(said).toContain("Two lines of Site are for Filed Cleo: each line is another person.");
    expect(JSON.stringify(res)).not.toMatch(new RegExp(`guest ${guestId.slice(2, 6)}|Contact ${contactId.slice(2, 6)}|${guestId}|${contactId}`, "i"));
  });

  it("says nothing of what is left of the Metric Pool to a key", async () => {
    const unhost = await hostedInstallation();
    const s = await space();
    cleanups.push(unhost); // after the Workspace is gone: the flag cannot go before.
    await setCloudOrganisationPool({ keyId: "test" } as never, await organisationIdOf(s.id), 1);
    const file = { format: "ziffr.setup/1", metrics: [{ key: "a", name: "A" }, { key: "b", name: "B" }] };
    // The person may count the Pool and is told; their key is answered as anyone else.
    expect((await checkSetup(s.by, file)).limits.map((l) => l.path)).toEqual(["metrics"]);
    const by: KeyActor = { ...s.by, key: { id: randomUUID(), scopes: ["metrics:read"] } };
    expect((await checkSetup(by, file)).limits).toEqual([]);
  });

  it("matches no address for a key: known and unknown answer alike", async () => {
    const s = await space();
    const [guest, known, member] = [address("guest"), address("known"), address("member")];
    await s.person("guest", { email: guest });
    await s.contact({ email: known });
    await s.person("member", { email: member });
    const by: KeyActor = { ...s.by, key: { id: randomUUID(), scopes: ["metrics:read"] } };
    const kit = {
      ...KIT,
      positions: [...KIT.positions, { key: "deputy", name: "Deputy", people: "one" }],
      contents: { ...KIT.contents, metrics: [{ ...KIT.contents.metrics[0], standIn: "deputy" }] },
    };
    const file = (g: string, c: string, m: string) => ({
      format: "ziffr.setup/1", kit: { file: kit },
      people: [{ key: "g", name: "Gil", email: g, as: "guest" }, { key: "c", name: "Cleo", email: c, as: "contact" }, { key: "m", name: "Mo", email: m, as: "member" }],
      choices: { lines: [{ repeat: "site", person: "c" }, { repeat: "site", person: "m" }], who: [{ position: "deputy", person: "g" }] },
      groups: [{ name: "Site managers", people: ["g", "c", "m"] }],
      shares: [{ metric: "visits", with: "Site managers", as: "viewer" }],
    });
    const answer = await checkSetup(by, file(guest, known, member));
    expect(answer).toEqual(await checkSetup(by, file(address("a"), address("b"), address("c"))));
    expect(answer.not_checked.map((n) => n.path)).toEqual(["people"]);
    expect(answer.will_make.some((t) => ["contact", "invitation", "person"].includes(t.kind))).toBe(false);
    expect(answer.exists_already).toEqual([]);
  });

  it("looks only in this Workspace and at what the person sees", async () => {
    const s = await space();
    const other = await space();
    const theirs = await other.metric(other.owner, { name: "Elsewhere" });
    const admin = await s.person("admin");
    const hidden = await s.metric(s.owner, { name: "Hidden" });
    const res = await checkSetup(s.actor(admin, "admin"), {
      format: "ziffr.setup/1", metrics: [{ key: "h", name: "Hidden" }],
      history: [{ metric: theirs.slug, period: "2025-01-01", value: 1 }, { metric: hidden.slug, period: "2025-01-01", value: 1 }],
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

  it("reports what the operations of a run would refuse", async () => {
    const s = await space();
    const admin = await s.person("admin");
    const theirs = await s.metric(s.owner, { name: "Theirs" });
    const old = await s.metric(admin, { name: "Old", archived_at: new Date().toISOString() });
    await db().from("shares").insert({ workspace_id: s.id, object_type: "metric", object_id: theirs.id, user_id: admin, role: "viewer" });
    const res = await checkSetup(s.actor(admin, "admin"), {
      format: "ziffr.setup/1",
      metrics: [{ key: "mood", name: "Mood", kind: "rating", scale: "yes-no" }],
      people: [{ key: "g", name: "Gil", email: address("g"), as: "guest" }, { key: "m", name: "Mo", email: address("m"), as: "member" }],
      history: [{ metric: "mood", period: "2025-01-01", value: 7 }, { metric: old.slug, period: "2025-01-01", value: 1 }],
      targets: [{ metric: "mood", period: "2025-01-01", value: 2 }, { metric: theirs.slug, period: "2025-01-01", value: 2 }],
      projections: [{ metric: "mood", period: "2099-01-01", value: 2 }],
      shares: [{ metric: theirs.slug, with: "m", as: "viewer" }, { metric: "mood", with: "g", as: "editor" }],
      standIns: [{ metric: theirs.slug, person: "m", standIn: "g" }],
      submitters: [{ metric: theirs.slug, people: ["m"] }],
      schedules: [{ metrics: [theirs.slug], every: "month" }],
      alerts: [{ metric: "mood", condition: { kind: "below", value: 1 } }, { metric: theirs.slug, condition: { kind: "missing_after_due" } }],
    });
    expect(res.problems.map((p) => p.path).sort()).toEqual([
      "alerts[0].metric", "alerts[1].condition", "history[0].value", "history[1].metric", "projections[0].metric", "schedules[0].metrics[0]",
      "shares[0].metric", "shares[1].as", "standIns[0].metric", "standIns[0].standIn", "submitters[0].metric", "targets[0].metric", "targets[1].metric",
    ]);
  });

  it("names each Deck of the Starter Kit that is not made", async () => {
    const s = await space();
    const deck = (key: string, name: string, suggests?: string) => ({ key, template: { format: "ziffr.deck-template/1", name, slots: [{ label: "Visits", ...(suggests ? { suggests } : {}), multiple: true }], slides: [{ shapes: [{ shape: "widget", view: "number", slots: [0], x: 64, y: 56, w: 300, h: 80 }] }] } });
    const kit = { ...KIT, contents: { ...KIT.contents, decks: [deck("one", "One", "visits"), deck("two", "Two")] } };
    const res = await checkSetup(s.by, { ...example(), kit: { file: kit } });
    expect(res.problems).toEqual([{ path: "kit.file.contents.decks[1]", message: "The Deck “Two” is not made: its Slots take Metrics this set-up does not make." }]);
  });

  it("asks each question once: a long file makes no more reads than the different things it names", async () => {
    const s = await space();
    const admin = await s.person("admin");
    const theirs = await Promise.all(Array.from({ length: 40 }, (_, i) => s.metric(s.owner, { name: `Theirs ${i}` })));
    await db().from("shares").insert(theirs.map((m) => ({ workspace_id: s.id, object_type: "metric", object_id: m.id, user_id: admin, role: "viewer" })));
    const spies = [vi.spyOn(db(), "from"), vi.spyOn(db(), "rpc")];
    const reads = async (file: Record<string, unknown>) => {
      spies.forEach((x) => x.mockClear());
      const res = await checkSetup(s.actor(admin, "admin"), { format: "ziffr.setup/1", ...file });
      return { res, reads: spies.reduce((n, x) => n + x.mock.calls.length, 0) };
    };
    const day = (i: number) => new Date(Date.UTC(2000, i, 1)).toISOString().slice(0, 10);
    const rows = (n: number) => ({ targets: Array.from({ length: n }, (_, i) => ({ metric: theirs[0]!.slug, period: day(i), value: 1 })) });
    await reads(rows(1)); // what is read once per process is read now
    const one = await reads(rows(1));
    const many = await reads(rows(2000));
    expect(one.res.problems.map((p) => p.path)).toEqual(["targets[0].metric"]);
    expect(many.res.problems).toHaveLength(100);
    expect(many.reads).toBe(one.reads);

    const named = (n: number) => ({
      targets: theirs.slice(0, n).map((m) => ({ metric: m.slug, period: day(0), value: 1 })),
      projections: theirs.slice(0, n).map((m) => ({ metric: m.slug, period: "2099-01-01", value: 1 })),
    });
    const few = await reads(named(1));
    const all = await reads(named(theirs.length));
    expect(all.res.problems).toHaveLength(2 * theirs.length);
    expect(all.reads).toBe(few.reads);
    spies.forEach((x) => x.mockRestore());
  });
});

const FLOW = KIT.contents.workflows[0]!;
const REVENUE = { key: "revenue", submitters: ["finance"], metric: { format: "ziffr.metric/1", name: "Revenue", period: "month", aggregation: "sum", polarity: "higher" } };
/** The Kit of the spec's example: a weekly number per site, Revenue beside it and a Workflow "approved" for Revenue. */
const SPEC_KIT = {
  ...KIT,
  positions: [...KIT.positions, { key: "finance", name: "Finance", people: "one" }],
  contents: {
    metrics: [{ ...KIT.contents.metrics[0]!, metric: { ...KIT.contents.metrics[0]!.metric, period: "week" } }, REVENUE],
    workflows: [
      { key: "weekly", per: "site", template: FLOW.template },
      { key: "approved", template: { ...FLOW.template, name: "Approved" } },
    ],
  },
};

/** The spec's example file as it is written, with the Workspace holding its Dashboard Template and Theme. */
async function specSpace() {
  const s = await space();
  const template = await db().from("team_templates").insert({ workspace_id: s.id, owner_id: s.owner, kind: "dashboard", view: "dashboard", name: "Site overview", description: "", slots: [{ label: "Visits", multiple: true }], body: { widgets: [] }, w: 0, h: 0 }).select("id").single();
  if (template.error) throw new Error(template.error.message);
  const theme = await db().from("themes").insert({ ...STARTER_THEME, name: "Company", workspace_id: s.id, owner_id: s.owner, is_default: false });
  if (theme.error) throw new Error(theme.error.message);
  const base = example();
  const file = {
    ...base,
    kit: { file: SPEC_KIT as Record<string, unknown> },
    choices: { ...base.choices, who: [{ position: "finance", person: "me" }] },
    history: [{ metric: "visits", line: "Berlin", period: "2026-11-30", value: 412 }],
    workflows: [{ workflow: "approved", metrics: ["revenue"] }],
    dashboards: [{ template: "Site overview", fills: [["visits"]], theme: "Company" }],
    brief: {
      sentences: ["Each site sends its visits.", "Revenue is approved.", "I hold the weekly meeting.", "Visits come from the till."],
      coverage: [
        { ref: "S1", results: ["kit.contents.metrics[0]", "choices.lines"] },
        { ref: "S2", results: ["workflows[0]"] },
        { ref: "S3", yours: "Hold the meeting." },
        { ref: "S4", gap: "A till link is not part of the file." },
      ],
    },
  };
  return { ...s, file };
}

describe("checkSetup: workflows, dashboards and the brief's coverage", () => {
  it("passes the spec's example, says what it would make, and writes nothing", async () => {
    const s = await specSpace();
    const before = await counts(s.id);
    const res = await checkSetup(s.by, s.file);
    expect(res.problems).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.will_make.filter((t) => t.kind === "workflow").map((t) => t.name)).toEqual(["Month, Berlin", "Month, Hamburg", "Approved"]);
    expect(res.will_make.filter((t) => t.kind === "dashboard")).toEqual([{ path: "dashboards[0]", kind: "dashboard", name: "Site overview" }]);
    expect(res.rounds.voice.map((r) => r.what)).toContain("Dashboards from a Dashboard Template");
    expect(await counts(s.id)).toEqual(before);
  });

  it("names each mistake with its path", async () => {
    const s = await specSpace();
    const before = await counts(s.id);
    const paths = async (change: object) => (await checkSetup(s.by, { ...s.file, brief: undefined, ...change })).problems.map((p) => p.path);
    const flow = (workflow: string, ...metrics: string[]) => ({ workflow, metrics });

    expect(await paths({ workflows: [flow("nothing", "revenue")] })).toContain("workflows[0].workflow");
    expect(await paths({ workflows: [flow("approved", "nothing")] })).toContain("workflows[0].metrics[0]");
    expect(await paths({ workflows: [flow("approved", "visits")] })).toContain("workflows[0].metrics[0]");
    // Every Workflow outside the Repeats has an entry, and none names Costs.
    const two = { ...SPEC_KIT, contents: { ...SPEC_KIT.contents, metrics: [...SPEC_KIT.contents.metrics, { ...REVENUE, key: "costs", metric: { ...REVENUE.metric, name: "Costs" } }] } };
    expect(await paths({ kit: { file: two }, workflows: [flow("approved", "revenue")] })).toContain("workflows");

    const board = (more: object) => ({ dashboards: [{ template: "Site overview", fills: [["visits"]], ...more }] });
    expect(await paths(board({ template: "nothing" }))).toEqual(["dashboards[0].template"]);
    expect(await paths(board({ theme: "nothing" }))).toEqual(["dashboards[0].theme"]);
    expect(await paths(board({ fills: [["visits"], ["revenue"]] }))).toEqual(["dashboards[0].fills"]);
    expect(await paths(board({ fills: [["nothing"]] }))).toEqual(["dashboards[0].fills[0][0]"]);

    const brief = { sentences: ["One.", "Two."], coverage: [{ ref: "S1", results: ["kit.contents.metrics[9]"] }] };
    expect(await paths({ brief })).toEqual(["brief.coverage[0].results[0]", "brief.sentences[1]"]);
    expect(await counts(s.id)).toEqual(before);
  });

  it("says once how many places in a referenced Starter Kit it did not look up", async () => {
    const s = await space();
    const sentences = Array.from({ length: 30 }, () => "x");
    const coverage = sentences.map((_, i) => ({ ref: `S${i + 1}`, results: Array.from({ length: 20 }, () => "kit.contents.a") }));
    const res = await checkSetup(s.by, { format: "ziffr.setup/1", kit: { ref: { included: "ziffr/none" } }, brief: { sentences, coverage } });
    expect(res.not_checked.filter((n) => n.path.startsWith("brief.coverage"))).toEqual([
      { path: "brief.coverage", message: "600 places in a Starter Kit named by reference were not looked up." },
    ]);
  });

  it("answers a Dashboard Template and a Theme of another Workspace like missing ones", async () => {
    const theirs = await specSpace();
    const s = await space();
    const res = await checkSetup(s.by, { format: "ziffr.setup/1", metrics: [{ key: "a", name: "A" }], dashboards: [{ template: "Site overview", fills: [["a"]], theme: "Company" }] });
    expect(res.problems.map((p) => p.path)).toEqual(["dashboards[0].template", "dashboards[0].theme"]);
    expect(JSON.stringify(res)).not.toContain(theirs.id);
  });
});
