// The Showcase Runner against the real database (spec 0098, ticket "the Showcase Runner"; GLOSSARY: Showcase): the fund
// example is built, read back, applied again, reset and taken away, and the teardown reaches nothing that has no mark.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { db } from "./db";
import { makeOffer } from "./offers";
import { runRunner } from "./showcase-cli";
import { applyShowcase, resetShowcase, showcasesAreOn, teardownShowcase } from "./showcase-runner";
import { getMetrics } from "./workspace-data";
import { forgetWorkspaceKey } from "./workspace-keys";
import { workspace } from "./test/db-fixtures";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/guides/examples/showcases/fund");
const readFile = (p: string) => { try { return new Uint8Array(readFileSync(join(folder, p))); } catch { return undefined; } };
const checked = checkShowcaseText(readFileSync(join(folder, "showcase.json"), "utf8"), { readFile });
const file = checked.expanded!;
const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile };
const ID = `t${randomUUID().slice(0, 8)}`;
const OTHER = `u${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
const DEMO = "d3e00000-0000-4000-8000-000000000001";
let savedSetting: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setSwitch = async (on: boolean) => { await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: on ? "true" : "false" })); };
const ids = async (showcase: string) => ((await must(db().from("workspaces").select("id, showcase_slug").eq("showcase_id", showcase))) as { id: string; showcase_slug: string }[]);
const loopCount = file.workspaces.length;

beforeAll(async () => {
  savedSetting = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Runner admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await setSwitch(true);
});
afterAll(async () => {
  for (const s of [ID, OTHER]) await teardownShowcase(admin, s).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (savedSetting === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: savedSetting });
});

describe("the Showcase Runner", () => {
  it("refuses unless ZIFFR_SHOWCASES is on, and for anyone but an Installation Admin", async () => {
    await setSwitch(false);
    expect(await showcasesAreOn()).toBe(false);
    await expect(applyShowcase(admin, ID, file, ctx)).rejects.toThrow(/switched off/);
    await expect(teardownShowcase(admin, ID)).rejects.toThrow(/switched off/);
    await setSwitch(true);
    await expect(applyShowcase({ personId: "t-nobody" }, ID, file, ctx)).rejects.toThrow(/Installation Admins/);
  });

  it("builds the fund example, and a second apply changes nothing", async () => {
    const first = await applyShowcase(admin, ID, file, ctx);
    expect(first.workspaces.length).toBe(loopCount);
    expect(first.workspaces.every((w) => w.action === "built")).toBe(true);
    const rows = await ids(ID);
    expect(rows.length).toBe(loopCount);
    // People are made up: no sign-in, every address under .invalid.
    const made = (await must(db().from("profiles").select("email, auth_user_id, made_up_in").in("made_up_in", rows.map((r) => r.id)))) as { email: string; auth_user_id: string | null }[];
    expect(made.length).toBeGreaterThan(0);
    expect(made.every((p) => p.auth_user_id === null && p.email.endsWith(".invalid"))).toBe(true);
    // An Offer from each company to the fund.
    const fund = rows.find((r) => r.showcase_slug === "fund")!;
    const offers = (await must(db().from("offers").select("source_workspace_id").eq("target_workspace_id", fund.id).is("withdrawn_at", null))) as { source_workspace_id: string }[];
    const companies = rows.filter((r) => r.showcase_slug !== "fund");
    expect(new Set(offers.map((o) => o.source_workspace_id))).toEqual(new Set(companies.map((r) => r.id)));
    // NRR has values, the newest of them in the period of today.
    const alder = rows.find((r) => r.showcase_slug === "alder-software")!;
    const nrr = (await getMetrics(alder.id)).find((m) => m.name.toLowerCase().includes("net revenue retention") || m.name.toLowerCase() === "nrr");
    expect(nrr).toBeDefined();
    const obs = (await must(db().from("observations").select("period_start").eq("workspace_id", alder.id).eq("metric_id", nrr!.id).order("period_start", { ascending: false }).limit(1))) as { period_start: string }[];
    expect(obs[0]!.period_start).toBe("2026-12-01");

    const again = await applyShowcase(admin, ID, file, ctx);
    expect(again.workspaces.every((w) => w.action === "unchanged")).toBe(true);
    expect((await ids(ID)).map((r) => r.id).sort()).toEqual(rows.map((r) => r.id).sort());
  });

  it("reset ends in the same state, with new Workspaces", async () => {
    const before = await ids(ID);
    const report = await resetShowcase(admin, ID, file, ctx);
    const after = await ids(ID);
    expect(after.map((r) => r.showcase_slug).sort()).toEqual(before.map((r) => r.showcase_slug).sort());
    expect(report.workspaces.every((w) => w.action === "built")).toBe(true);
    expect(after.some((r) => before.some((b) => b.id === r.id))).toBe(false);
  });

  it("an Offer from one Showcase to another is refused (one Organisation each)", async () => {
    await applyShowcase(admin, OTHER, file, ctx);
    const a = (await ids(ID)).find((r) => r.showcase_slug === "alder-software")!;
    const b = (await ids(OTHER)).find((r) => r.showcase_slug === "fund")!;
    const metric = (await getMetrics(a.id))[0]!;
    await expect(makeOffer({ personId: admin.personId, workspaceId: a.id, role: "owner" }, { metricId: metric.id, targetWorkspaceId: b.id })).rejects.toThrow();
    await teardownShowcase(admin, OTHER);
  });

  it("teardown deletes only the Showcase's own rows: a Workspace with the same name, the demo and a Practice Workspace survive", async () => {
    const plain = await workspace("Alder Software"); // same name, no mark
    const practice = await workspace("Alder Software", { practice: true });
    expect((await db().from("organisations").select("id").eq("showcase_id", ID)).data?.length).toBe(1);
    const demoBefore = (await db().from("workspaces").select("id").eq("id", DEMO)).data?.length ?? 0;
    try {
      const gone = await teardownShowcase(admin, ID);
      expect(gone.workspaces).toBe(loopCount);
      expect(gone.organisation).toBe(true);
      expect(await ids(ID)).toEqual([]);
      expect((await db().from("organisations").select("id").eq("showcase_id", ID)).data).toEqual([]);
      for (const w of [plain.id, practice.id]) expect((await db().from("workspaces").select("id").eq("id", w)).data?.length).toBe(1);
      expect((await db().from("workspaces").select("id").eq("id", DEMO)).data?.length ?? 0).toBe(demoBefore);
      // The database step itself refuses a Workspace without the mark, whatever Showcase is named.
      for (const w of [plain.id, practice.id, DEMO]) {
        const { data } = await db().rpc("delete_showcase_workspace", { p_workspace: w, p_showcase: ID });
        expect(data).toBe(false);
      }
      // ...and an Organisation without the mark.
      const orgOfPlain = (await db().from("workspaces").select("organisation_id").eq("id", plain.id).maybeSingle()).data?.organisation_id as string | null;
      if (orgOfPlain) expect((await db().rpc("delete_showcase_organisation", { p_organisation: orgOfPlain, p_showcase: ID })).data).toBe(false);
      expect((await db().from("workspaces").select("id").eq("id", plain.id)).data?.length).toBe(1);
    } finally {
      for (const w of [plain, practice]) { forgetWorkspaceKey(w.id); await w.cleanup(); }
    }
  });

  it("leaves no row in any table that can hold one", async () => {
    await applyShowcase(admin, ID, file, ctx);
    const before = (await ids(ID)).map((r) => r.id);
    await teardownShowcase(admin, ID);
    // Every table with a workspace_id column, read from the schema.
    const { data: tables } = await db().rpc("tables_with_workspace_id");
    expect(Array.isArray(tables) && tables.length > 10).toBe(true);
    for (const t of tables as string[]) {
      const { count, error } = await db().from(t).select("*", { count: "exact", head: true }).in("workspace_id", before);
      if (error) continue; // a table whose workspace_id is not a uuid is not one a Workspace's id can be in
      expect(count ?? 0, t).toBe(0);
    }
    const { count } = await db().from("profiles").select("*", { count: "exact", head: true }).in("made_up_in", before);
    expect(count ?? 0).toBe(0);
  });

  it("holds every Delivery of a Showcase Workspace in the Outbox, and refuses sending or sent", async () => {
    await applyShowcase(admin, ID, file, ctx);
    const w = (await ids(ID))[0]!;
    const person = ((await must(db().from("profiles").select("id").eq("made_up_in", w.id).limit(1))) as { id: string }[])[0]!;
    const made = await db().from("deliveries").insert({ workspace_id: w.id, connector: "email", recipient_id: person.id, kind: "notice", subject: "Hello", body: "Hello", mail_state: "queued" }).select("id, mail_state, last_error").single();
    expect(made.data).toMatchObject({ mail_state: "outbox", last_error: "Showcase Workspace: nothing is sent." });
    for (const mail_state of ["sending", "sent"]) expect((await db().from("deliveries").update({ mail_state }).eq("id", made.data!.id)).error?.code).toBe("ZF4P1");
    await teardownShowcase(admin, ID);
  });

  it("refuses to build over a Workspace another run is still building, and takes a long-stale one as abandoned", async () => {
    await applyShowcase(admin, ID, file, ctx);
    const target = (await ids(ID)).find((r) => r.showcase_slug === "alder-software")!;
    await must(db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", target.id));
    await expect(applyShowcase(admin, ID, file, ctx)).rejects.toThrow(/still building/);
    expect((await ids(ID)).some((r) => r.id === target.id)).toBe(true);
    await must(db().from("workspaces").update({ importing_at: new Date(Date.now() - 20 * 60_000).toISOString() }).eq("id", target.id));
    const report = await applyShowcase(admin, ID, file, ctx);
    expect(report.workspaces.find((x) => x.slug === "alder-software")?.action).toBe("rebuilt");
    await teardownShowcase(admin, ID);
  });

  it("rebuilding a Showcase of one Workspace keeps the Organisation, and the new Workspace points at it", async () => {
    const alder = file.workspaces.find((w) => w.slug === "alder-software")!;
    const one = { ...file, workspaces: [{ ...alder, offers: [], acceptsOffers: false }] };
    await applyShowcase(admin, ID, one, ctx);
    const org = (await must(db().from("organisations").select("id").eq("showcase_id", ID))) as { id: string }[];
    expect(org.length).toBe(1);
    const changed = { ...one, workspaces: [{ ...one.workspaces[0]!, acceptsOffers: true }] };
    const report = await applyShowcase(admin, ID, changed, ctx);
    expect(report.workspaces[0]!.action).toBe("rebuilt");
    const after = (await must(db().from("organisations").select("id").eq("showcase_id", ID))) as { id: string }[];
    expect(after.length).toBe(1);
    const w = (await must(db().from("workspaces").select("organisation_id").eq("showcase_id", ID))) as { organisation_id: string }[];
    expect(w).toEqual([{ organisation_id: after[0]!.id }]);
    await teardownShowcase(admin, ID);
  });

  it("makes no Offer from a Metric owned by a real person, and says so", async () => {
    const alder = file.workspaces.find((w) => w.slug === "alder-software")!;
    const fund = file.workspaces.find((w) => w.slug === "fund")!;
    // No made-up people: the Runner's own admin owns every Metric, and the admin is a real profile.
    const bare = { ...alder, people: [], groups: [], shares: [], dashboards: [], decks: [], metrics: alder.metrics.map((m) => ({ ...m, owner: undefined })), offers: [{ metrics: alder.metrics.slice(0, 1).map((m) => m.id), to: ["fund"] }] };
    const target = { ...fund, offers: [], acceptsOffers: true };
    const report = await applyShowcase(admin, ID, { ...file, workspaces: [bare, target] } as typeof file, ctx);
    expect(report.offers).toBe(0);
    expect(report.todo.join("\n")).toContain("not made: its owner is not a made-up person of this Showcase");
    const rows = await ids(ID);
    const offers = (await must(db().from("offers").select("id").eq("target_workspace_id", rows.find((r) => r.showcase_slug === "fund")!.id))) as { id: number }[];
    expect(offers.length).toBe(0);
    await teardownShowcase(admin, ID);
  });

  it("the command finds the person by the exact address: % and _ are no wildcards", async () => {
    const out = await runRunner(["teardown", folder, "--as", "%", "--id", ID]);
    expect(out.code).toBe(1);
    expect(out.out[0]).toMatch(/No person has the address/);
  });

  // The refusals of the other tables a Practice Workspace has (webhooks, channels) for a Showcase Workspace belong to the Showcase flag ticket.
  it.skip("TODO #2388 (the Showcase flag): a Showcase Workspace refuses a Webhook and a channel as a Practice Workspace does", () => {});
});
