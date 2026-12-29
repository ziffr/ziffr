// The Showcase Runner against the real database (spec 0098, ticket "the Showcase Runner"; GLOSSARY: Showcase): the fund
// example is built, read back, applied again, reset and taken away, and the teardown reaches nothing that has no mark.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { db } from "./db";
import { createInviteLink, inviteByEmail, setJoinDomain } from "./invitations";
import { makeOffer } from "./offers";
import { startSlackInstall } from "./slack-connection";
import { addContact } from "./team";
import { setTelegramEnabled } from "./telegram-connection";
import { createAccessKey } from "./access-keys";
import { addWorkspaceToConnection } from "./assistant-connections";
import { createCaptureAddress } from "./capture-address";
import { createFeedKey } from "./feeds";
import { boughtPlanOf, organisationBoughtPlan } from "./plan-status";
import { createViewLink } from "./view-links";
import { createWebhook } from "./webhooks";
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
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); // the fund example places offered widgets, which the core allows only with Offers on
});
afterAll(async () => {
  for (const s of [ID, OTHER]) await teardownShowcase(admin, s).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (savedSetting === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: savedSetting });
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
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

    // "ARR per head" is calculated from two numbers Alder offers (spec 0104 decision 13): made after the Offers through the core, worked out at once,
    // and Alder's Offers carry the switch.
    const perHead = (await getMetrics(fund.id)).find((m) => m.name === "ARR per head");
    expect(perHead?.uses_offered_inputs).toBe(true);
    const calculated = (await must(db().from("observations").select("value").eq("workspace_id", fund.id).eq("metric_id", perHead!.id))) as { value: number }[];
    expect(calculated.length).toBeGreaterThan(0);
    const allowing = (await must(db().from("offers").select("allow_calculations").eq("source_workspace_id", alder.id).eq("target_workspace_id", fund.id).is("withdrawn_at", null))) as { allow_calculations: boolean }[];
    expect(allowing.length).toBeGreaterThan(0);
    expect(allowing.every((o) => o.allow_calculations)).toBe(true);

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

  it("leaves an unchanged membership alone, and refuses one changed into another person or an Owner", async () => {
    await applyShowcase(admin, ID, file, ctx);
    const w = (await ids(ID))[0]!;
    const members = (await must(db().from("memberships").select("user_id, role").eq("workspace_id", w.id).neq("role", "owner"))) as { user_id: string; role: string }[];
    const m = members[0]!;
    const change = (patch: Record<string, unknown>) => db().from("memberships").update(patch).eq("workspace_id", w.id).eq("user_id", m.user_id);
    expect((await change({ role: m.role })).error).toBeNull();
    expect((await change({ role: "owner" })).error?.code).toBe("ZF4P2");
    expect((await change({ user_id: `t-${randomUUID()}` })).error?.code).toBe("ZF4P2");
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
    const bare = { ...alder, people: [], groups: [], shares: [], dashboards: [], decks: [], workflows: [], standIns: [], alerts: [], history: undefined, metrics: alder.metrics.map((m) => ({ ...m, owner: undefined, submitters: undefined, workflow: undefined })), offers: [{ metrics: alder.metrics.slice(0, 1).map((m) => m.id), to: ["fund"] }] };
    const target = { ...fund, offers: [], dashboards: [], acceptsOffers: true };
    const report = await applyShowcase(admin, ID, { ...file, workspaces: [bare, target] } as typeof file, ctx);
    expect(report.offers).toBe(0);
    expect(report.todo.join("\n")).toContain("not made: its owner is not a made-up person of this Showcase");
    const rows = await ids(ID);
    const offers = (await must(db().from("offers").select("id").eq("target_workspace_id", rows.find((r) => r.showcase_slug === "fund")!.id))) as { id: number }[];
    expect(offers.length).toBe(0);
    await teardownShowcase(admin, ID);
  });

  it("makes no calculated Metric whose owner is not a made-up person, and says so", async () => {
    const fund = file.workspaces.find((w) => w.slug === "fund")!;
    const alder = file.workspaces.find((w) => w.slug === "alder-software")!;
    // No made-up people: the Runner's own admin would own it, and the Runner never acts as that admin.
    const noOwner = { ...fund, people: [], groups: [], shares: [], dashboards: [], decks: [], workflows: [], standIns: [], alerts: [], history: undefined, metrics: fund.metrics.filter((m) => m.name === "ARR per head").map((m) => ({ ...m, owner: undefined })) };
    const report = await applyShowcase(admin, ID, { ...file, workspaces: [alder, noOwner] } as typeof file, ctx);
    expect(report.todo.join("\n")).toContain("“ARR per head” is not made: its owner is not a made-up person of this Showcase");
    const rows = await ids(ID);
    expect((await getMetrics(rows.find((r) => r.showcase_slug === "fund")!.id)).some((m) => m.name === "ARR per head")).toBe(false);
    await teardownShowcase(admin, ID);
  });

  it("the command finds the person by the exact address: % and _ are no wildcards", async () => {
    const out = await runRunner(["teardown", folder, "--as", "%", "--id", ID]);
    expect(out.code).toBe(1);
    expect(out.out[0]).toMatch(/No person has the address/);
  });

  // The gate (#2388): a Showcase Workspace refuses what a Practice Workspace refuses, the Installation Admin who owns it included.
  describe("a Showcase Workspace refuses what a Practice Workspace refuses", () => {
    const code = (r: { error: { code?: string } | null }) => r.error?.code;
    it("refuses an invitation, a Webhook, Slack, Telegram, a View Link and a Contact in the core, and an ordinary Workspace still does them", async () => {
      await applyShowcase(admin, ID, file, ctx);
      const ws = (await ids(ID))[0]!.id;
      const owner = { personId: admin.personId, workspaceId: ws, role: "owner" as const };
      const dash = (await must(db().from("dashboards").select("id").eq("workspace_id", ws).limit(1))) as { id: number }[];
      expect(dash.length).toBe(1);
      const attempts: [string, () => Promise<unknown>][] = [
        ["an invitation", () => inviteByEmail(owner, { email: "someone@example.org", role: "member" })],
        ["an invite link", () => createInviteLink(owner, "member")],
        ["domain joining", () => setJoinDomain(owner, "me@example.org", true)],
        ["a Webhook", () => createWebhook(owner, { name: "Hook", url: "https://example.org/hook" })],
        ["Slack", () => startSlackInstall(owner)],
        ["Telegram", () => setTelegramEnabled(owner, true)],
        ["a Contact", () => addContact(owner, { name: "Real Person", email: "real@example.org" })],
        ["a View Link", () => createViewLink(owner, "dashboard", dash[0]!.id, { label: "x", expires: "2099-01-01", frozen: false })],
      ];
      for (const [what, attempt] of attempts) await expect(attempt(), what).rejects.toThrow(/Showcase Workspace/);
      // The same in the database, for every table a Practice Workspace refuses.
      const refused = ((await db().rpc("showcase_refused_tables")).data ?? []) as string[];
      expect(refused.length).toBeGreaterThan(20);
      for (const t of ["access_keys", "capture_addresses", "whatsapp_connections", "whatsapp_sends", "whatsapp_templates"]) expect(refused).toContain(t);
      for (const table of refused) {
        expect([table, code(await db().from(table).insert({ workspace_id: ws, ...(table === "share_proposals" ? { kind: "view_link" } : {}) }))]).toEqual([table, "ZF4P2"]);
      }
      // A real person is no member, and a made-up person of another Workspace is none either.
      const real = `t-${randomUUID()}`;
      await must(db().from("profiles").insert({ id: real, name: "Real", role: "", color: "#000" }));
      expect(code(await db().from("memberships").insert({ workspace_id: ws, user_id: real, role: "member" }))).toBe("ZF4P2");
      await db().from("profiles").delete().eq("id", real);
      // An ordinary Workspace does all of this as before.
      const plain = await workspace("Plain");
      try {
        const p = await plain.person("owner");
        const plainOwner = plain.actor(p, "owner");
        await expect(createInviteLink(plainOwner, "member")).resolves.toBeTruthy();
        await expect(addContact(plainOwner, { name: "Real Person", email: "real@example.org" })).resolves.toBeTruthy();
        await expect(createWebhook(plainOwner, { name: "Hook", url: "https://example.org/hook" })).resolves.toBeTruthy();
      } finally { await plain.cleanup(); }
      await teardownShowcase(admin, ID);
    });

    it("makes no key, assistant, Feed Key or capture address, and shows no plan", async () => {
      await applyShowcase(admin, ID, file, ctx);
      const ws = (await ids(ID))[0]!.id;
      const owner = { personId: admin.personId, workspaceId: ws, role: "owner" as const };
      const end = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
      await expect(createAccessKey(owner, { name: "k", scopes: ["metrics:read"], expiresOn: end })).rejects.toThrow(/Showcase Workspace/);
      await expect(createFeedKey(owner, randomUUID(), { name: "k", expiresOn: end })).rejects.toThrow(/Showcase Workspace/);
      await expect(addWorkspaceToConnection(owner, { connectionId: randomUUID() }, ws, ["metrics:read"])).rejects.toThrow(/Showcase Workspace/);
      await expect(createCaptureAddress(owner)).rejects.toThrow(/not available/);
      // The database refuses the same, with nothing before it.
      expect(code(await db().from("access_keys").insert({ workspace_id: ws, created_by: admin.personId, name: "k", prefix: randomUUID().slice(0, 12), secret_hash: "x", scopes: ["metrics:read"], expires_on: end }))).toBe("ZF4P2");
      expect(code(await db().from("capture_addresses").insert({ workspace_id: ws, person_id: admin.personId, secret_hash: "x" }))).toBe("ZF4P2");
      // A Showcase Workspace behaves as a Practice one does for the plan: none is shown.
      const before = process.env.ZIFFR_CLOUD_KEY;
      process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
      try {
        // Even with a bought plan on its Organisation, which would show for any other Workspace there.
        const org = ((await db().from("workspaces").select("organisation_id").eq("id", ws).single()).data as { organisation_id: string }).organisation_id;
        expect((await db().from("organisations").update({ paid_plan: true, implicit: false }).eq("id", org)).error).toBeNull();
        expect(await boughtPlanOf(org, false)).not.toBeNull();
        expect(await organisationBoughtPlan(owner)).toBeNull();
      } finally { if (before === undefined) delete process.env.ZIFFR_CLOUD_KEY; else process.env.ZIFFR_CLOUD_KEY = before; }
      await teardownShowcase(admin, ID);
    });

    it("keeps every Delivery in the Outbox and lets none be sending or sent", async () => {
      await applyShowcase(admin, ID, file, ctx);
      const ws = (await ids(ID))[0]!.id;
      const put = (mail_state: string) => db().from("deliveries").insert({ workspace_id: ws, connector: "email", recipient_id: admin.personId, kind: "notice", subject: "Hello", body: "Hello", mail_state }).select("mail_state").single();
      expect((await put("queued")).data?.mail_state).toBe("outbox");
      expect(code(await put("sending"))).toBe("ZF4P1");
      expect(code(await put("sent"))).toBe("ZF4P1");
      await teardownShowcase(admin, ID);
    });
  });

  describe("Offers stay inside one Showcase", () => {
    it("refuses an ordinary Workspace in the Showcase's Organisation, and an Offer between a Showcase Workspace and an outside one", async () => {
      await applyShowcase(admin, ID, file, ctx);
      const rows = await ids(ID);
      const org = ((await must(db().from("organisations").select("id").eq("showcase_id", ID))) as { id: string }[])[0]!.id;
      const plain = await workspace("Outside");
      try {
        // Moved into the Showcase's Organisation, an outside Workspace is refused: the Showcase's Organisation holds only its own.
        expect((await db().from("workspaces").update({ organisation_id: org }).eq("id", plain.id)).error?.code).toBe("ZF4S0");
        // And a Showcase Workspace may not leave it.
        expect((await db().from("workspaces").update({ organisation_id: null }).eq("id", rows[0]!.id)).error?.code).toBe("ZF4S0");
        // The Offer check itself: a Metric of a Showcase Workspace offered to an outside Workspace, even one that accepts Offers.
        const outsideOrg = await must(db().from("organisations").insert({ name: "Outside org" }).select("id").single());
        const out = randomUUID();
        await must(db().from("workspaces").insert({ id: out, name: "Outside two", organisation_id: (outsideOrg as { id: string }).id, accepts_offers: true }));
        const metric = (await getMetrics(rows[0]!.id))[0]!;
        const owner = { personId: admin.personId, workspaceId: rows[0]!.id, role: "owner" as const };
        await expect(makeOffer(owner, { metricId: metric.id, targetWorkspaceId: out })).rejects.toThrow();
        // Straight into the table too: the database refuses it, by the Showcase rule or the Organisation rule.
        expect((await db().from("offers").insert({ source_workspace_id: rows[0]!.id, target_workspace_id: out, metric_id: metric.id, beyond_members: false })).error).not.toBeNull();
        await db().from("workspaces").delete().eq("id", out);
        await db().from("organisations").delete().eq("id", (outsideOrg as { id: string }).id);
      } finally { await plain.cleanup(); }
      await teardownShowcase(admin, ID);
    });
  });
});
