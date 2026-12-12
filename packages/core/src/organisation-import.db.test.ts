// Organisation import (GLOSSARY: Organisation Export, Organisation, Offer; spec 0111 ticket 6), against the real database: the dry run
// writes nothing, the confirm step makes the Organisation, its Workspaces and the Offers between them, a failure leaves nothing
// behind, and a key or an unconfirmed report gets nowhere.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { Forbidden } from "./actor";
import { db } from "./db";
import { forgetWorkspaceKey } from "./workspace-keys";
import { writeWorkspaceExportAll } from "./workspace-export-file";
import { importOrganisation, previewOrganisationImport } from "./organisation-import";
import { createFirstOrganisation } from "./organisations";
import { endStaleImports, latestImport } from "./workspace-import";
import { ensureWorkspaceKey } from "./workspace-keys";
import { archiveOf } from "./test/organisation-archive";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
// A hook on the switch that opens a target to Offers: a failure there comes after both Workspaces were made.
const hook = vi.hoisted(() => ({ fail: false, undoFails: false, blind: false }));
vi.mock("./accepts-offers", async (orig) => {
  const real = await orig<typeof import("./accepts-offers")>();
  return { ...real, setAcceptsOffers: async (...a: Parameters<typeof real.setAcceptsOffers>) => { if (hook.fail) throw new Error("boom"); return real.setAcceptsOffers(...a); } };
});

// A hook that makes the undo of a half-made Workspace fail, to see that the group row stays for the sweep.
vi.mock("./workspace-keys", async (orig) => {
  const real = await orig<typeof import("./workspace-keys")>();
  return { ...real, undoImportingWorkspace: async (...a: Parameters<typeof real.undoImportingWorkspace>) => { if (hook.undoFails) throw new Error("boom"); return real.undoImportingWorkspace(...a); } };
});
// A hook that hides the Organisation the person administers from the check at confirm, so the Organisation step itself is reached.
vi.mock("./workspace-allowance", async (orig) => {
  const real = await orig<typeof import("./workspace-allowance")>();
  return { ...real, organisationOfNewWorkspace: async (...a: Parameters<typeof real.organisationOfNewWorkspace>) => (hook.blind ? null : real.organisationOfNewWorkspace(...a)) };
});

const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 57).toString("base64");
  hook.fail = false;
  hook.undoFails = false;
  hook.blind = false;
  for (const name of ["ZIFFR_HOSTED", "ZIFFR_OFFERS"]) await db().from("installation_settings").upsert({ name, value: "true" }).throwOnError();
});
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  for (const name of ["ZIFFR_HOSTED", "ZIFFR_OFFERS"]) await db().from("installation_settings").delete().eq("name", name);
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});

const metricDoc = (name: string) => ({ format: "ziffr.metric/1", name, period: "month", aggregation: "sum", polarity: "higher" }) as const;
/** A Workspace file of `name` holding the importer as its Admin and one Metric, and an Offer made to `offerTo` where given. */
const wsFile = (name: string, email: string, offerTo?: string): WorkspaceExportRecord[] => [
  { kind: "header", format: offerTo ? "ziffr.workspace-export/3" : "ziffr.workspace-export/4", ziffr: "0.50.0", exportedAt: "2026-12-01T10:00:00Z", workspace: { name, timeZone: "Europe/Berlin", yearStart: 1 } } as WorkspaceExportRecord,
  { kind: "person", id: "me", name: "The importer", email, role: "admin", groups: [] },
  { kind: "metric", id: "m1", key: "orders", metric: metricDoc(`${name} orders`) },
  ...(offerTo ? [{ kind: "offer", direction: "made", metric: "m1", name: `${name} orders`, workspace: offerTo, state: "live", madeAt: "2026-11-01T10:00:00Z" } as WorkspaceExportRecord] : []),
  { kind: "value", metric: "m1", period: "2026-04-01", value: 14 },
];
async function archive(email: string, orgName: string, offer = true, offerTo = "South") {
  const gz = async (rs: WorkspaceExportRecord[]) => Buffer.from(await writeWorkspaceExportAll(rs));
  const p = join(tmpdir(), `ziffr-orgtest-${randomUUID()}.tar`);
  await writeFile(p, archiveOf([
    { name: "01-north.jsonl.gz", bytes: await gz(wsFile("North", email, offer ? offerTo : undefined)) },
    { name: "02-south.jsonl.gz", bytes: await gz(wsFile("South", email)) },
  ], orgName, (m) => { (m.workspaces as { name: string }[]).forEach((w, i) => { w.name = ["North", "South"][i]; }); }));
  return p;
}
/** A person with an address; by default one who owns no Workspace yet (so on a hosted Installation they have no Organisation to join). */
async function importer(ownsAWorkspace = false) {
  const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
  let org: string | undefined;
  if (ownsAWorkspace) {
    org = (await db().from("organisations").insert({ name: `Mine ${randomUUID().slice(0, 8)}` }).select("id").single().throwOnError()).data!.id as string;
    cleanups.push(async () => { await db().from("organisation_admins").delete().eq("organisation_id", org!); await db().from("organisations").delete().eq("id", org!); });
  }
  const w = await workspace("Home", org ? { organisation: org } : {});
  cleanups.push(w.cleanup);
  await w.person("owner");
  const person = await w.person(ownsAWorkspace ? "owner" : "member", { email });
  // Only an Organisation Admin keeps new Workspaces in the Organisation (spec 0086).
  if (org) await db().from("organisation_admins").insert({ organisation_id: org, person_id: person }).throwOnError();
  return { person, email };
}
const count = async (table: string) => (await db().from(table).select("*", { count: "exact", head: true })).count;
const orgsNamed = async (name: string) => (await db().from("organisations").select("id").eq("name", name)).data ?? [];
function track(orgName: string) {
  cleanups.push(async () => {
    for (const o of await orgsNamed(orgName)) {
      const ws = (await db().from("workspaces").select("id").eq("organisation_id", o.id)).data ?? [];
      for (const w of ws) { forgetWorkspaceKey(w.id); await db().from("offers").delete().eq("source_workspace_id", w.id); await db().from("workspaces").delete().eq("id", w.id); }
      await db().from("organisation_admins").delete().eq("organisation_id", o.id);
      await db().from("organisations").delete().eq("id", o.id);
    }
  });
}

describe("an Organisation import", () => {
  it("dry run reports every Workspace and the Offer and writes nothing", async () => {
    const { person, email } = await importer();
    const org = `Org ${randomUUID().slice(0, 8)}`;
    track(org);
    const before = { w: await count("workspaces"), o: await count("organisations"), j: await count("workspace_imports") };
    const report = await previewOrganisationImport({ personId: person }, await archive(email, org));
    expect(report.organisationName).toBe(org);
    expect(report.organisation).toBe("new");
    expect(report.workspaces.map((w) => w.name)).toEqual(["North", "South"]);
    expect(report.offers.toMake).toEqual([{ from: "w1", to: "w2", metric: "North orders" }]);
    expect(report.confirmation).toMatch(/^[0-9a-f]{64}$/);
    expect({ w: await count("workspaces"), o: await count("organisations"), j: await count("workspace_imports") }).toEqual(before);
  });

  it("makes the Organisation with the importer as Admin and Owner, both Workspaces and the Offer", async () => {
    const { person, email } = await importer();
    const org = `Org ${randomUUID().slice(0, 8)}`;
    track(org);
    const report = await previewOrganisationImport({ personId: person }, await archive(email, org));
    const result = await importOrganisation({ personId: person }, await archive(email, org), report.confirmation);
    expect(result.workspaces).toHaveLength(2);
    expect(result.offersMade).toBe(1);
    const [made] = await orgsNamed(org);
    const admins = (await db().from("organisation_admins").select("person_id").eq("organisation_id", made.id)).data ?? [];
    expect(admins.map((a) => a.person_id)).toEqual([person]);
    const ws = (await db().from("workspaces").select("id, name, importing_at, accepts_offers").eq("organisation_id", made.id).order("name")).data ?? [];
    expect(ws.map((w) => [w.name, w.importing_at])).toEqual([["North", null], ["South", null]]);
    expect(ws[1].accepts_offers).toBe(true);
    for (const w of ws) {
      const m = (await db().from("memberships").select("role").eq("workspace_id", w.id).eq("user_id", person)).data ?? [];
      expect(m.map((x) => x.role)).toEqual(["owner"]);
    }
    expect(((await db().from("offers").select("id").eq("source_workspace_id", ws[0].id)).data ?? []).length).toBe(1);
  });

  it("undoes every Workspace and the Organisation when a step after the Workspaces fails", async () => {
    const { person, email } = await importer();
    const org = `Org ${randomUUID().slice(0, 8)}`;
    track(org);
    const report = await previewOrganisationImport({ personId: person }, await archive(email, org));
    const before = await count("workspaces");
    hook.fail = true;
    await expect(importOrganisation({ personId: person }, await archive(email, org), report.confirmation)).rejects.toThrow(/Nothing was kept/);
    expect(await orgsNamed(org)).toEqual([]);
    expect(await count("workspaces")).toBe(before);
  });

  it("refuses a key, a report that was not confirmed and a wrong digest, and makes nothing", async () => {
    const { person, email } = await importer();
    const org = `Org ${randomUUID().slice(0, 8)}`;
    track(org);
    const before = await count("workspaces");
    await expect(previewOrganisationImport({ personId: person, viaKey: true }, await archive(email, org))).rejects.toBeInstanceOf(Forbidden);
    await expect(importOrganisation({ personId: person, key: {} }, await archive(email, org), "x")).rejects.toBeInstanceOf(Forbidden);
    await expect(importOrganisation({ personId: person }, await archive(email, org), undefined)).rejects.toThrow(/confirm/);
    await expect(importOrganisation({ personId: person }, await archive(email, org), "0".repeat(64))).rejects.toThrow(/confirm/);
    expect(await orgsNamed(org)).toEqual([]);
    expect(await count("workspaces")).toBe(before);
  });

  it("refuses a person who administers an Organisation on a hosted Installation (new Workspaces stay there), in the dry run and at confirm, and writes nothing", async () => {
    const { person, email } = await importer(true);
    const org = `Org ${randomUUID().slice(0, 8)}`;
    track(org);
    const before = { w: await count("workspaces"), o: await count("organisations") };
    await expect(previewOrganisationImport({ personId: person }, await archive(email, org))).rejects.toThrow(/already administer/);
    await expect(importOrganisation({ personId: person }, await archive(email, org), "0".repeat(64))).rejects.toThrow(/already administer/);
    expect({ w: await count("workspaces"), o: await count("organisations") }).toEqual(before);
  });

  it("two confirms at once make one Organisation (the Organisation step refuses the second, which makes nothing)", async () => {
    const { person, email } = await importer(true);
    const org = `Org ${randomUUID().slice(0, 8)}`;
    track(org);
    // The other confirm just made an Organisation for this person; the check at confirm is blind to it (as when both passed it together),
    // so only the statement that makes the Organisation can refuse. With an unconditional create this would make a second one.
    hook.blind = true;
    const report = await previewOrganisationImport({ personId: person }, await archive(email, org));
    const before = await count("workspaces");
    await expect(importOrganisation({ personId: person }, await archive(email, org), report.confirmation)).rejects.toThrow(/already administer an Organisation on this Ziffr.*would make a second one\. Nothing was kept/);
    expect(await orgsNamed(org)).toEqual([]);
    expect(await count("workspaces")).toBe(before);
    expect(((await db().from("workspace_imports").select("id").eq("created_by", person).eq("held_group", true)).data ?? []).length).toBe(0);
  });

  it("the create itself makes the Organisation only for a person who has none, however many ask at once", async () => {
    const { person } = await importer();
    const name = `Org ${randomUUID().slice(0, 8)}`;
    track(name);
    const made = await Promise.all([1, 2, 3, 4].map(() => createFirstOrganisation({ personId: person }, name, randomUUID())));
    expect(made.filter((m) => m !== null)).toHaveLength(1);
    expect(await orgsNamed(name)).toHaveLength(1);
  });

  it("the group row is never the person's latest import", async () => {
    const { person } = await importer();
    await db().from("workspace_imports").insert({ created_by: person, status: "done", step: "Organisation import", held_group: true }).throwOnError();
    cleanups.push(async () => { await db().from("workspace_imports").delete().eq("created_by", person); });
    expect(await latestImport(person)).toBeNull();
  });

  it("a failed undo leaves the group row for the sweep, which then finishes the job", async () => {
    const { person, email } = await importer();
    const org = `Org ${randomUUID().slice(0, 8)}`;
    track(org);
    const report = await previewOrganisationImport({ personId: person }, await archive(email, org));
    hook.fail = true;
    hook.undoFails = true;
    await expect(importOrganisation({ personId: person }, await archive(email, org), report.confirmation)).rejects.toThrow(/Nothing was kept/);
    const groups = (await db().from("workspace_imports").select("id").eq("created_by", person).eq("held_group", true)).data ?? [];
    expect(groups).toHaveLength(1);
    expect(await orgsNamed(org)).toHaveLength(1);
    hook.undoFails = false;
    await db().from("workspace_imports").update({ updated_at: new Date(Date.now() - 600_000).toISOString() }).eq("id", groups[0].id);
    await endStaleImports();
    expect(await orgsNamed(org)).toEqual([]);
    expect(((await db().from("workspace_imports").select("id").eq("id", groups[0].id)).data ?? []).length).toBe(0);
  });

  describe("a crash midway (job rows left held, heartbeat stopped)", () => {
    /** What a dead Organisation import leaves: its Organisation, the Admin row, hidden Workspaces with `done` jobs, a group row. */
    async function crashed(person: string, opts: { heartbeatAgeSeconds: number; opened?: boolean }) {
      const org = (await db().from("organisations").insert({ name: `Dead ${randomUUID().slice(0, 8)}` }).select("id").single().throwOnError()).data!.id as string;
      await db().from("organisation_admins").insert({ organisation_id: org, person_id: person }).throwOnError();
      const group = randomUUID();
      const stamp = new Date(Date.now() - opts.heartbeatAgeSeconds * 1000).toISOString();
      await db().from("workspace_imports").insert({ id: group, created_by: person, status: "done", step: "Organisation import", held_group: true, organisation_id: org, made_organisation: true, updated_at: stamp }).throwOnError();
      const ws: string[] = [];
      for (const n of ["Held A", "Held B"]) {
        const w = await workspace(n, { organisation: org });
        ws.push(w.id);
        await db().from("workspaces").update({ importing_at: opts.opened ? null : new Date().toISOString() }).eq("id", w.id).throwOnError();
        await db().from("workspace_imports").insert({ created_by: person, workspace_id: w.id, status: "done", import_group: group, updated_at: stamp }).throwOnError();
      }
      cleanups.push(async () => {
        for (const id of ws) { forgetWorkspaceKey(id); await db().from("workspaces").delete().eq("id", id); }
        await db().from("workspace_imports").delete().eq("created_by", person);
        await db().from("organisation_admins").delete().eq("organisation_id", org);
        await db().from("organisations").delete().eq("id", org);
      });
      return { org, ws, group };
    }
    const exists = async (table: string, id: string) => ((await db().from(table).select("id").eq("id", id)).data ?? []).length === 1;

    it("the sweep undoes every hidden Workspace and the Organisation, and a retry then works", async () => {
      const { person, email } = await importer();
      const dead = await crashed(person, { heartbeatAgeSeconds: 600 });
      const name = `Org ${randomUUID().slice(0, 8)}`;
      track(name);
      // The retry's dry run sweeps first: the dead Organisation no longer stops it.
      const report = await previewOrganisationImport({ personId: person }, await archive(email, name));
      for (const w of dead.ws) expect(await exists("workspaces", w)).toBe(false);
      expect(await exists("organisations", dead.org)).toBe(false);
      expect(await exists("workspace_imports", dead.group)).toBe(false);
      const result = await importOrganisation({ personId: person }, await archive(email, name), report.confirmation);
      expect(result.workspaces).toHaveLength(2);
    });

    it("never touches an import that is still alive", async () => {
      const { person } = await importer();
      const live = await crashed(person, { heartbeatAgeSeconds: 5 });
      await endStaleImports();
      for (const w of live.ws) expect(await exists("workspaces", w)).toBe(true);
      expect(await exists("organisations", live.org)).toBe(true);
      expect(await exists("workspace_imports", live.group)).toBe(true);
    });

    it("a STALLED live import is swept, then its final open REFUSES and no half Organisation stays", async () => {
      const { person } = await importer();
      const stalled = await crashed(person, { heartbeatAgeSeconds: 600 });
      await endStaleImports();
      // The live process wakes: its heartbeat refuses (row gone) and its final open opens nothing.
      const opened = await db().rpc("open_import_group", { p_group: stalled.group, p_workspaces: stalled.ws });
      expect(opened.data).toBe(0);
      for (const w of stalled.ws) expect(await exists("workspaces", w)).toBe(false);
      expect(await exists("organisations", stalled.org)).toBe(false);
    });

    it("a claimed group (sweep under way) refuses the final open even while its Workspaces still exist", async () => {
      const { person } = await importer();
      const stalled = await crashed(person, { heartbeatAgeSeconds: 600 });
      const claim = await db().rpc("claim_import_group", { p_group: stalled.group, p_before: new Date(Date.now() - 120_000).toISOString() });
      expect(claim.data).toBe(true);
      expect((await db().rpc("open_import_group", { p_group: stalled.group, p_workspaces: stalled.ws })).data).toBe(0);
      for (const w of stalled.ws) expect((await db().from("workspaces").select("importing_at").eq("id", w).single()).data!.importing_at).not.toBeNull();
    });

    it("the opposite race: the final open first, then the sweep finds nothing to undo and the Workspaces keep their keys", async () => {
      const { person } = await importer();
      const late = await crashed(person, { heartbeatAgeSeconds: 600 });
      for (const w of late.ws) expect(await ensureWorkspaceKey(w)).toBe(true);
      expect((await db().rpc("open_import_group", { p_group: late.group, p_workspaces: late.ws })).data).toBe(2);
      await endStaleImports();
      for (const w of late.ws) {
        expect(await exists("workspaces", w)).toBe(true);
        expect(((await db().from("workspace_keys").select("workspace_id").eq("workspace_id", w)).data ?? []).length).toBeGreaterThan(0);
      }
      expect(await exists("organisations", late.org)).toBe(true);
    });

    it("never touches Workspaces that were opened, nor the Organisation that holds them", async () => {
      const { person } = await importer();
      const done = await crashed(person, { heartbeatAgeSeconds: 600, opened: true });
      await endStaleImports();
      for (const w of done.ws) expect(await exists("workspaces", w)).toBe(true);
      expect(await exists("organisations", done.org)).toBe(true);
    });
  });

  it("an Offer to a name that matches an EXISTING Workspace is left out, and no existing Workspace starts to accept Offers", async () => {
    const { person, email } = await importer();
    const org = `Org ${randomUUID().slice(0, 8)}`;
    track(org);
    const home = (await db().from("memberships").select("workspace_id").eq("user_id", person)).data![0].workspace_id as string;
    const before = (await db().from("workspaces").select("accepts_offers").eq("id", home).single()).data!.accepts_offers;
    // The file's Offer goes to "Home", the name of a Workspace of this Installation that is not in the archive.
    const report = await previewOrganisationImport({ personId: person }, await archive(email, org, true, "Home"));
    expect(report.offers.toMake).toEqual([]);
    expect(report.offers.cannot.map((o) => o.why)).toEqual(["Its other Workspace is not in the file."]);
    const result = await importOrganisation({ personId: person }, await archive(email, org, true, "Home"), report.confirmation);
    expect(result.offersMade).toBe(0);
    expect((await db().from("workspaces").select("accepts_offers").eq("id", home).single()).data!.accepts_offers).toBe(before);
    expect(((await db().from("offers").select("id").eq("target_workspace_id", home)).data ?? []).length).toBe(0);
    const [made] = await orgsNamed(org);
    const ws = (await db().from("workspaces").select("accepts_offers").eq("organisation_id", made.id)).data ?? [];
    expect(ws.every((w) => w.accepts_offers === false)).toBe(true);
  });
});
