// The Partner Library (GLOSSARY: Partner Library): who may add, see, remove and apply a kit.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { addKitConnection, kitCode } from "./connections";
import { addKitVersion, applyKit, hasPartnerFeatures, listKitLibrary, removeKitVersion } from "./library";
import { listKitOffers } from "./offers";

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

async function setUp(name: string, partner = true) {
  const w = await workspace(name);
  cleanups.push(w.cleanup);
  const owner = w.actor(await w.person("owner"));
  if (partner) {
    await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(w.id), { size: null, overrides: ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null })) });
  }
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
});
