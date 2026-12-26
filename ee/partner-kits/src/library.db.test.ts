// The Partner Library (GLOSSARY: Partner Library): who may add, see, remove and apply a kit.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { db } from "@ziffr/core/db";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { addKitConnection, dropKitCode, endKitConnection, kitCode } from "./connections";
import { addKitVersion, applyKit, hasPartnerFeatures, keptLibrary, listKitLibrary, removeKitVersion } from "./library";
import { listKitClients, listKitOffers, withdrawKitOffer } from "./offers";

const cleanups: (() => Promise<void>)[] = [];

beforeEach(async () => {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  cleanups.push(await hostedInstallation());
});
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0).reverse()) await c();
});

const kit = (version: string, id = "partner/agency-kpis") => JSON.stringify({
  format: "ziffr.pack/1", id, name: "Agency KPIs", version, author: { name: "Agency" }, license: "MIT", summary: "The numbers an agency starts with.",
  contents: { metrics: [{ key: "leads", metric: { format: "ziffr.metric/1", name: "Leads", description: "Leads in the month.", period: "month", aggregation: "sum", polarity: "higher" } }] },
});

/** Gives or takes a Workspace's partner features. */
const features = async (workspaceId: string, on: boolean) =>
  setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(workspaceId), { size: null, overrides: on ? ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null })) : [] });

async function setUp(name: string, partner = true) {
  const w = await workspace(name);
  cleanups.push(w.cleanup);
  const owner = w.actor(await w.person("owner"));
  if (partner) await features(w.id, true);
  return { w, owner };
}

describe("Partner Library", () => {
  it("keeps versions for the partner's Owners and Admins only, and applies one as a Kit Offer", async () => {
    const p = await setUp("Agency");
    const c = await setUp("Client", false);
    await addKitVersion(p.owner, kit("1.0.0"));
    await addKitVersion(p.owner, kit("1.1.0"));
    await expect(addKitVersion(p.owner, kit("1.1.0"))).rejects.toThrow(/in the library already/);
    await expect(addKitVersion(p.owner, kit("1.0.0", "ziffr/agency"))).rejects.toThrow(/ziffr\//);
    await expect(addKitVersion(p.owner, "{}")).rejects.toThrow(/cannot be added/);

    const [listed] = await listKitLibrary(p.owner);
    expect(listed.versions.map((v) => v.version)).toEqual(["1.1.0", "1.0.0"]);
    expect(JSON.stringify(listed)).not.toContain("Leads");

    const member = p.w.actor(await p.w.person("member"), "member");
    for (const who of [member, { ...p.owner, key: { id: "k", name: "k" } } as never]) {
      await expect(listKitLibrary(who)).rejects.toThrow();
      await expect(addKitVersion(who, kit("2.0.0"))).rejects.toThrow();
      await expect(removeKitVersion(who, listed.versions[0].id)).rejects.toThrow();
    }

    const { id: connectionId } = await addKitConnection(c.owner, await kitCode(p.owner));
    await expect(applyKit(member, listed.versions[0].id, connectionId)).rejects.toThrow();
    const offer = await applyKit(p.owner, listed.versions[0].id, connectionId);
    expect(offer).toMatchObject({ version: "1.1.0", state: "open" });
    expect((await listKitOffers(c.owner)).map((o) => o.id)).toEqual([offer.id]);

    await removeKitVersion(p.owner, listed.versions[0].id);
    await removeKitVersion(p.owner, listed.versions[1].id);
    expect(await listKitLibrary(p.owner)).toEqual([]);
    expect(await listKitOffers(c.owner)).toHaveLength(1);
  });

  it("is closed to another Workspace, a client and a partner without the features", async () => {
    const p = await setUp("Agency");
    const other = await setUp("Other agency");
    const c = await setUp("Client", false);
    await addKitVersion(p.owner, kit("1.0.0"));
    const version = (await listKitLibrary(p.owner))[0].versions[0].id;
    const { id: connectionId } = await addKitConnection(c.owner, await kitCode(other.owner));

    expect(await listKitLibrary(other.owner)).toEqual([]);
    await expect(applyKit(other.owner, version, connectionId)).rejects.toThrow();
    await expect(removeKitVersion(other.owner, version)).rejects.toThrow();
    await expect(removeKitVersion(c.owner, version)).rejects.toThrow();

    expect(await hasPartnerFeatures(c.owner)).toBe(false);
    await expect(listKitLibrary(c.owner)).rejects.toThrow();
    await expect(addKitVersion(c.owner, kit("1.0.0"))).rejects.toThrow();
    await expect(applyKit(c.owner, version, connectionId)).rejects.toThrow();
    expect(await listKitOffers(c.owner)).toEqual([]);
  });

  it("lets a partner that lost the features take down what is out, and nothing more", async () => {
    const p = await setUp("Agency");
    const c = await setUp("Client", false);
    await addKitVersion(p.owner, kit("1.0.0"));
    const version = (await listKitLibrary(p.owner))[0].versions[0].id;
    const { id: connectionId } = await addKitConnection(c.owner, await kitCode(p.owner));
    const offer = await applyKit(p.owner, version, connectionId);
    await features(p.w.id, false);

    await expect(listKitLibrary(p.owner)).rejects.toThrow();
    await expect(listKitClients(p.owner)).rejects.toThrow();
    await expect(addKitVersion(p.owner, kit("2.0.0"))).rejects.toThrow();
    await expect(applyKit(p.owner, version, connectionId)).rejects.toThrow();
    const member = p.w.actor(await p.w.person("member"), "member");
    await expect(listKitLibrary(member, { kept: true })).rejects.toThrow();
    await expect(listKitClients(member, { kept: true })).rejects.toThrow();
    await expect(keptLibrary(member)).rejects.toThrow();

    expect(await keptLibrary(p.owner)).toEqual({ any: true, code: true });
    expect(await listKitLibrary(p.owner, { kept: true })).toHaveLength(1);
    expect((await listKitClients(p.owner, { kept: true }))[0].offers).toHaveLength(1);
    await withdrawKitOffer(p.owner, offer.id);
    await removeKitVersion(p.owner, version);
    await endKitConnection(p.owner, connectionId);
    await dropKitCode(p.owner);
    expect(await keptLibrary(p.owner)).toEqual({ any: false, code: false });
  });

  it("keeps a kit whose last version is removed while a new one is added, and lists none without a version", async () => {
    const p = await setUp("Agency");
    await addKitVersion(p.owner, kit("1.0.0"));
    for (let i = 1; i <= 5; i++) {
      const [{ versions }] = await listKitLibrary(p.owner);
      await Promise.all([removeKitVersion(p.owner, versions[0].id), addKitVersion(p.owner, kit(`1.0.${i}`))]);
      expect((await listKitLibrary(p.owner))[0].versions.map((v) => v.version)).toEqual([`1.0.${i}`]);
    }
    await db().from("partner_kits").insert({ workspace_id: p.w.id, pack_id: "partner/empty", name: "Empty" });
    expect((await listKitLibrary(p.owner)).map((k) => k.name)).toEqual(["Agency KPIs"]);
  });

  it("adds nothing when a version is refused, and holds the limits under the lock", async () => {
    const p = await setUp("Agency");
    const add = (pack: string, version: string, limits: { kits?: number; versions?: number; bytes?: number } = {}) => db().rpc("partner_kit_add", {
      p_workspace: p.w.id, p_pack: pack, p_name: "Kit", p_version: version, p_file: "x".repeat(10), p_person: p.owner.personId,
      p_max_kits: limits.kits ?? 50, p_max_versions: limits.versions ?? 30, p_max_bytes: limits.bytes ?? 1000,
    });
    const kits = async () => (await db().from("partner_kits").select("pack_id").eq("workspace_id", p.w.id)).data!.map((k) => k.pack_id as string);

    // The version insert fails: its kit is not left behind.
    expect((await add("partner/bad", "1")).error).not.toBeNull();
    expect(await kits()).toEqual([]);

    const both = await Promise.all([add("partner/a", "1.0.0", { bytes: 15 }), add("partner/b", "1.0.0", { bytes: 15 })]);
    expect(both.map((r) => (r.data as { refused?: string }).refused ?? "added").sort()).toEqual(["added", "bytes"]);
    const [first] = await kits();
    expect(await kits()).toHaveLength(1);
    expect((await add("partner/c", "1.0.0", { kits: 1 })).data).toEqual({ refused: "kits" });
    expect((await add(first, "1.0.1", { versions: 1 })).data).toEqual({ refused: "versions" });
    expect(await kits()).toEqual([first]);
  });
});
