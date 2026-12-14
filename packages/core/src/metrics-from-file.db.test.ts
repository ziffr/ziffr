// Creating many Metrics from a Metric File (GLOSSARY: Metric File; spec 0115) against the real database: who may, the Owner
// email, no message or person made, the Plan limit, running it twice, one bad row, the Audit Log, and "same as the form".
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { createMetric } from "./metrics";
import { createMetricsFromFile, previewMetricsFromFile, METRIC_NAME_TAKEN } from "./metrics-from-file-run";
import { openRows } from "./sealed-columns";
import { auditRowsOf, organisationIdOf, workspace } from "./test/db-fixtures";
import { blockInOrganisationOf } from "./test/organisation-admin-fixtures";
import { setDefaultRetention } from "./retention-setting";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const file = (...lines: string[]) => lines.join("\n");
const mail = (tag: string) => `${tag}-${Math.random().toString(36).slice(2, 8)}@files.test`;

/** Everything a file must leave alone: people, memberships, Shares, messages and Prompts of the Workspace. */
async function footprint(id: string) {
  const n = async (table: string, col = "workspace_id") => (await db().from(table).select("*", { count: "exact", head: true }).eq(col, id)).count ?? 0;
  const { count: profiles } = await db().from("profiles").select("*", { count: "exact", head: true });
  return { memberships: await n("memberships"), shares: await n("shares"), deliveries: await n("deliveries"), prompts: await n("prompts"), profiles, metrics: await n("metrics"), audit: await n("audit_events") };
}
const metricsOf = async (id: string) => await openRows("metrics", id, (await db().from("metrics").select("id, slug, owner_id, name").eq("workspace_id", id).order("id")).data ?? []) as { id: number; slug: string; owner_id: string; name: string }[];
async function team() {
  const w = await ws();
  const sara = await w.person("owner"); const adi = await w.person("admin", { email: mail("adi") });
  const ben = await w.person("member"); const gus = await w.person("guest");
  return { w, sara, adi, ben, gus, A: w.actor(sara, "owner") };
}

describe("who may", () => {
  it("lets an Owner and an Admin, and refuses a Member, a Guest, a key, a stranger claiming a role, and the demo", async () => {
    const t = await team();
    const text = file("Name", "One");
    expect((await createMetricsFromFile(t.A, text)).ok).toBe(true);
    expect((await previewMetricsFromFile(t.w.actor(t.adi, "admin"), text)).ok).toBe(true);
    await expect(previewMetricsFromFile(t.w.actor(t.ben, "member"), text)).rejects.toBeInstanceOf(Forbidden);
    await expect(createMetricsFromFile(t.w.actor(t.gus, "guest"), text)).rejects.toBeInstanceOf(Forbidden);
    await expect(createMetricsFromFile({ ...t.A, viaKey: true }, text)).rejects.toBeInstanceOf(Forbidden);
    // An Organisation Admin who is not a Member of this Workspace has no membership: a claimed role is not enough.
    const stranger = await (await ws()).person("owner");
    await expect(previewMetricsFromFile(t.w.actor(stranger, "admin"), text)).rejects.toBeInstanceOf(Forbidden);
    await expect(createMetricsFromFile(t.w.actor(stranger, "owner"), text)).rejects.toBeInstanceOf(Forbidden);
    await expect(previewMetricsFromFile({ personId: t.sara, workspaceId: DEMO_WORKSPACE_ID, role: "owner" }, text)).rejects.toThrow();
    expect((await metricsOf(t.w.id)).length).toBe(1);
  });
});

describe("the Owner email", () => {
  it("makes the Metric owned by a Member found by email (any case), and by the uploader for everything else, listed", async () => {
    const t = await team();
    const lena = await t.w.person("member", { email: mail("lena") });
    const lenaEmail = (await db().from("profiles").select("email").eq("id", lena).single()).data!.email as string;
    const guest = await t.w.person("guest", { email: mail("guest") });
    const guestEmail = (await db().from("profiles").select("email").eq("id", guest).single()).data!.email as string;
    const contact = await t.w.contact({ email: mail("contact") });
    const contactEmail = (await db().from("contacts").select("email").eq("person_id", contact).single()).data!.email as string;
    const other = await ws();
    const outsider = await other.person("member", { email: mail("out") });
    const outsiderEmail = (await db().from("profiles").select("email").eq("id", outsider).single()).data!.email as string;
    const text = file(
      "Name,Owner email",
      `Found,${lenaEmail.toUpperCase()}`, `Guest owner,${guestEmail}`, `Contact owner,${contactEmail}`, `Elsewhere,${outsiderEmail}`, "Nobody,", `Myself,${(await db().from("profiles").select("email").eq("id", t.adi).single()).data!.email}`,
    );
    const before = await footprint(t.w.id);
    const adi = t.w.actor(t.adi, "admin");
    const r = await createMetricsFromFile(adi, text);
    if (!r.ok) throw new Error(r.message);
    const byName = new Map((await metricsOf(t.w.id)).map((m) => [m.name as string, m.owner_id as string]));
    expect(byName.get("Found")).toBe(lena);
    for (const n of ["Guest owner", "Contact owner", "Elsewhere", "Nobody"]) expect(byName.get(n)).toBe(t.adi);
    expect(byName.get("Myself")).toBe(t.adi);
    expect(r).toMatchObject({ made: 6, needOwner: 4, failed: 0, skipped: 0, stoppedAtLimit: false });
    expect(r.needOwnerMetrics.map((m) => m.name)).toEqual(["Guest owner", "Contact owner", "Elsewhere", "Nobody"]);
    // The Metric of a Member is not given away to the uploader: no id, no link for what they do not own.
    expect(r.results.find((x) => x.name === "Found")).not.toHaveProperty("metricId");
    // No person made, nobody invited or told, no Share left on the uploader, no Prompt.
    const after = await footprint(t.w.id);
    expect({ ...after, metrics: 0, audit: 0 }).toEqual({ ...before, metrics: 0, audit: 0 });
    // The Metric made for Lena has no Editor Share for the admin and no hand-over Version.
    const found = (await metricsOf(t.w.id)).find((m) => m.name === "Found")!;
    expect((await db().from("shares").select("id").eq("object_type", "metric").eq("object_id", found.id)).data).toEqual([]);
  });

  it("never lets a caller of createMetric name an owner unless an Owner or Admin acts as a person", async () => {
    const t = await team();
    await expect(createMetric(t.w.actor(t.ben, "member"), { name: "X" }, undefined, { ownerId: t.sara })).rejects.toBeInstanceOf(Forbidden);
    await expect(createMetric(t.A, { name: "X" }, undefined, { ownerId: t.gus })).rejects.toBeInstanceOf(Forbidden);
    const stranger = await (await ws()).person("member");
    await expect(createMetric(t.A, { name: "X" }, undefined, { ownerId: stranger })).rejects.toBeInstanceOf(Forbidden);
    await expect(createMetric({ ...t.A, viaKey: true }, { name: "X" }, undefined, { ownerId: t.ben })).rejects.toBeInstanceOf(Forbidden);
    expect((await metricsOf(t.w.id)).length).toBe(0);
  });
});

describe("the preview", () => {
  it("creates and writes nothing, marks each row, and says how many more Metrics the Plan allows", async () => {
    const t = await team();
    await t.w.metric(t.sara, { name: "Taken" });
    await t.w.limit(5);
    const before = await footprint(t.w.id);
    const p = await previewMetricsFromFile(t.A, file("Name,Owner email,How often", "Fresh,,Monthly", "taken ,,Monthly", "Fresh,,Monthly", ",,Monthly", "Other,,Bogus"));
    if (!p.ok) throw new Error(p.message);
    expect(p.rows.map((r) => r.state)).toEqual(["needs_owner", "exists", "same_name", "problem", "problem"]);
    expect(p.rows[1].message).toBe(METRIC_NAME_TAKEN);
    expect(p.rows[2].message).toBe("Same name as row 2.");
    expect(p.counts).toMatchObject({ total: 5, needOwner: 1, exists: 1, sameName: 1, problem: 2, willMake: 0 });
    expect(p.room).toBeGreaterThanOrEqual(4);
    expect(await footprint(t.w.id)).toEqual(before);
  });

  it("answers nothing about a Metric the uploader cannot see: the row is made, in the preview and the run alike", async () => {
    const t = await team();
    await t.w.metric(t.ben, { name: "Private" });
    await t.w.metric(t.sara, { name: "Visible" });
    const text = file("Name", "Private", "Visible");
    const p = await previewMetricsFromFile(t.A, text);
    if (!p.ok) throw new Error(p.message);
    expect(p.rows.map((r) => r.state)).toEqual(["needs_owner", "exists"]);
    expect(p.rows[1].message).toBe(METRIC_NAME_TAKEN);
    const r = await createMetricsFromFile(t.A, text);
    expect(r).toMatchObject({ ok: true, made: 1, skipped: 1 });
    expect(r.ok && r.results[0].state).toBe("made_needs_owner");
    expect((await metricsOf(t.w.id)).filter((m) => m.name === "Private").length).toBe(2);
    // Re-upload: the Metric the file made is the uploader's own, so it is seen and now matches.
    expect(await createMetricsFromFile(t.A, text)).toMatchObject({ made: 0, skipped: 2 });
  });
});

describe("running it", () => {
  it("makes nothing a second time, and a name is taken in any case, Archived Metrics included", async () => {
    const t = await team();
    await t.w.metric(t.sara, { name: "Old one", archived_at: new Date().toISOString() });
    const text = file("Name", "Alpha", "Beta", "old ONE");
    const first = await createMetricsFromFile(t.A, text);
    expect(first).toMatchObject({ ok: true, made: 2, skipped: 1 });
    const second = await createMetricsFromFile(t.A, text);
    expect(second).toMatchObject({ ok: true, made: 0, skipped: 3, failed: 0 });
    expect((await metricsOf(t.w.id)).length).toBe(3);
  });

  it("stops at the first row the Plan refuses and says so for the rest, skipped and problem rows not counting", async () => {
    const t = await team();
    await t.w.limit(2);
    const text = file("Name,How often", "A,Monthly", "B,Monthly", "C,Monthly", "D,Monthly", "E,Monthly", "F,Bogus");
    const p = await previewMetricsFromFile(t.A, text);
    if (!p.ok || p.room === null) throw new Error("expected a room");
    expect(p.rows.filter((r) => r.waits).length).toBe(5 - p.room);
    const r = await createMetricsFromFile(t.A, text, p.previewKey);
    if (!r.ok) throw new Error(r.message);
    expect(r.made).toBe(p.room);
    expect(r.stoppedAtLimit).toBe(true);
    expect(r.results.filter((x) => x.state === "limit_reached").length).toBe(5 - p.room);
    expect(r.results.at(-1)).toMatchObject({ state: "not_made" });
    expect((await metricsOf(t.w.id)).length).toBe(p.room);
  });

  it("refuses to confirm a different file than the one previewed", async () => {
    const t = await team();
    const p = await previewMetricsFromFile(t.A, file("Name", "One"));
    if (!p.ok) throw new Error(p.message);
    expect(await createMetricsFromFile(t.A, file("Name", "Two"), p.previewKey)).toMatchObject({ ok: false, reason: "changed" });
    expect((await metricsOf(t.w.id)).length).toBe(0);
  });

  it("does not let one bad row hide the others", async () => {
    const t = await team();
    const r = await createMetricsFromFile(t.A, file("Name,Target from", "Good,1", "Bad,abc", "Fine,"));
    expect(r).toMatchObject({ ok: true, made: 2, failed: 1 });
    expect((await metricsOf(t.w.id)).map((m) => m.name)).toEqual(["Good", "Fine"]);
  });

  it("refuses a file as a whole in plain words, writing nothing", async () => {
    const t = await team();
    expect(await createMetricsFromFile(t.A, "Description\nx")).toMatchObject({ ok: false, reason: "no_name_column" });
    expect((await auditRowsOf(t.w.id, "metrics.created_from_file")).length).toBe(0);
  });

  it("sends no Prompt to a Submitter and makes their Token", async () => {
    const t = await team();
    const email = (await db().from("profiles").select("email").eq("id", t.adi).single()).data!.email as string;
    const r = await createMetricsFromFile(t.A, file("Name,Who submits", `Asked,${email}; ghost@nowhere.test`));
    if (!r.ok) throw new Error(r.message);
    expect(r.results[0].notes.join(" ")).toContain("ghost@nowhere.test");
    expect(r.results[0].notes.join(" ")).not.toContain(email);
    const m = (await metricsOf(t.w.id))[0];
    expect((await db().from("tokens").select("submitter_id").eq("metric_id", m.id)).data).toEqual([{ submitter_id: t.adi }]);
    expect((await db().from("prompts").select("id", { count: "exact", head: true }).eq("metric_id", m.id)).count).toBe(0);
    expect((await db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", t.w.id)).count).toBe(0);
  });
});

describe("the Audit Log", () => {
  it("writes one line per Metric made with from_file, the name sealed, and one summary with counts only", async () => {
    const t = await team();
    const secret = `Secret ${Math.random().toString(36).slice(2, 8)}`;
    const r = await createMetricsFromFile(t.A, file("Name,Owner email", `${secret},nobody@x.test`, `${secret} two,`, `${secret},`));
    expect(r).toMatchObject({ ok: true, made: 2, skipped: 1 });
    const lines = await auditRowsOf(t.w.id, "metric.created");
    expect(lines.length).toBe(2);
    for (const l of lines) expect(l.details).toMatchObject({ from_file: true });
    const raw = (await db().from("audit_events").select("object_name").eq("workspace_id", t.w.id).eq("kind", "metric.created")).data ?? [];
    for (const x of raw) expect(String(x.object_name)).not.toContain(secret);
    const summary = await auditRowsOf(t.w.id, "metrics.created_from_file");
    expect(summary.length).toBe(1);
    expect(summary[0].details).toEqual({ asked: 3, made: 2, skipped: 1, failed: 0, need_owner: 2, stopped_at_limit: false });
    expect(JSON.stringify(summary)).not.toContain(secret);
    expect(JSON.stringify(summary)).not.toContain("nobody@x.test");
  });
});

describe("same as the form", () => {
  it("makes a Metric equal to one the form makes from the same fields, apart from its file Version", async () => {
    const t = await team();
    const fields = { name: "Deals won", description: "Closed deals", unit: "deals", unitPosition: "after", format: "number", decimals: 1, period: "week", polarity: "lower", aggregation: "average", targetMin: 1, targetMax: 5, submissionRule: "add", askNote: "never" };
    const viaForm = await createMetric(t.A, { ...fields, name: "By form" });
    const r = await createMetricsFromFile(t.A, file("Name,Description,Unit,Unit position,Number style,Decimals,How often,Which way is good,Periods add up as,Target from,Target to,If a period gets several values,Ask for a note", "Deals won,Closed deals,deals,After,Number,1,Weekly,Lower is better,Average,1,5,Sum,Never"));
    expect(r).toMatchObject({ ok: true, made: 1 });
    const cols = "unit, unit_position, format, decimals, period, polarity, aggregation, submission_rule, ask_note, sources, attainment_method, workflow_id, owner_id";
    const a = (await db().from("metrics").select(cols).eq("id", viaForm.id).single()).data;
    const b = (await db().from("metrics").select(cols).eq("workspace_id", t.w.id).eq("slug", "deals-won").single()).data;
    expect(b).toEqual(a);
  });
});

describe("who may own, and what is sent", () => {
  const emailOf = async (id: string) => (await db().from("profiles").select("email").eq("id", id).single()).data!.email as string;

  it("sends nothing to the named Owner when the Workspace has a default Retention, for several rows", async () => {
    const t = await team();
    const lena = await t.w.person("member", { email: mail("lena") });
    await setDefaultRetention(t.A, { keep_months: 25, then: "condense", into: "quarter" } as never);
    const email = await emailOf(lena);
    const before = await footprint(t.w.id);
    const r2 = await createMetricsFromFile(t.A, file("Name,Owner email", `Four,${email}`, `Five,${email}`, `Six,${email}`));
    if (!r2.ok) throw new Error(r2.message);
    const made = (await metricsOf(t.w.id)).filter((m) => ["Four", "Five", "Six"].includes(m.name));
    expect(made.map((m) => m.owner_id)).toEqual([lena, lena, lena]);
    // The default Retention is on them, and nobody was told: no delivery for Lena or for the uploader.
    const { data: kept } = await db().from("metrics").select("retention_pending").in("id", made.map((m) => m.id));
    expect((kept ?? []).every((k) => k.retention_pending !== null)).toBe(true);
    expect((await db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", t.w.id).eq("recipient_id", lena)).count).toBe(0);
    expect((await footprint(t.w.id)).deliveries).toBe(before.deliveries);
  });

  it("treats a blocked Member like a stranger: the uploader owns it, with the same note, in preview and run; the form refuses them", async () => {
    const t = await team();
    const bea = await t.w.person("member", { email: mail("bea") });
    const outsider = await (await ws()).person("member", { email: mail("out") });
    const unblock = await blockInOrganisationOf(t.w.id, bea);
    cleanups.unshift(unblock);
    const text = file("Name,Owner email", `Blocked,${await emailOf(bea)}`, `Elsewhere,${await emailOf(outsider)}`);
    const pv = await previewMetricsFromFile(t.A, text);
    if (!pv.ok) throw new Error(pv.message);
    const bare = (notes: string[], who: string) => notes.map((n) => n.replace(who, "X"));
    expect(bare(pv.rows[0].notes, await emailOf(bea))).toEqual(bare(pv.rows[1].notes, await emailOf(outsider)));
    expect(pv.rows[0].message).toBe(pv.rows[1].message);
    const r = await createMetricsFromFile(t.A, text);
    if (!r.ok) throw new Error(r.message);
    expect(bare(r.results[0].notes, await emailOf(bea))).toEqual(bare(r.results[1].notes, await emailOf(outsider)));
    expect(r.results[0].message).toBe(r.results[1].message);
    expect((await metricsOf(t.w.id)).map((m) => m.owner_id)).toEqual([t.sara, t.sara]);
    await expect(createMetric(t.A, { name: "Direct" }, undefined, { ownerId: bea })).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses an Organisation Admin who has no role in the Workspace, in preview and run", async () => {
    const t = await team();
    const org = await organisationIdOf(t.w.id);
    const admin = await (await ws()).person("owner");
    await db().from("organisation_admins").insert({ organisation_id: org, person_id: admin }).throwOnError();
    cleanups.unshift(async () => { await db().from("organisation_admins").delete().eq("organisation_id", org).eq("person_id", admin); });
    const text = file("Name", "Nope");
    await expect(previewMetricsFromFile(t.w.actor(admin, "admin"), text)).rejects.toBeInstanceOf(Forbidden);
    await expect(createMetricsFromFile(t.w.actor(admin, "owner"), text)).rejects.toBeInstanceOf(Forbidden);
    expect((await metricsOf(t.w.id)).length).toBe(0);
  });
});
