// Who has which version (GLOSSARY: Partner Library, Kit Connection): what a partner may see of its clients' installs, and who may not.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@ziffr/core/db";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { changedKitItems, uninstallPack, updatePackFile } from "@ziffr/core/pack-updates";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { addKitConnection, endKitConnection, kitCode } from "./connections";
import { acceptKitOffer, offerKit } from "./offers";
import { listKitVersions } from "./versions";

const cleanups: (() => Promise<void>)[] = [];

beforeEach(async () => {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  cleanups.push(await hostedInstallation());
});
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0).reverse()) await c();
});

const kit = (version: string) => JSON.stringify({
  format: "ziffr.pack/1", id: "partner/agency-kpis", name: "Agency KPIs", version, author: { name: "Agency" }, license: "MIT", summary: "The numbers an agency starts with.",
  contents: {
    metrics: [{ key: "leads", metric: { format: "ziffr.metric/1", name: "Leads", description: "Leads in the month.", period: "month", aggregation: "sum", polarity: "higher" } }],
    themes: [{ key: "look", theme: {
      format: "ziffr.theme/1", name: "Agency Theme", fonts: { heading: "source-serif", body: "inter", figures: "ibm-plex-mono" }, radius: 6, cards: "flat",
      colors: { canvas: "#f4f1ea", surface: "#ffffff", ink: "#1a1a1a", muted: "#6b6b6b", rule: "#d9d4c7", accent: "#b4441c", good: "#2e7d32", bad: "#c62828", band: "#e8e2d0", data: ["#1f4e79", "#b4441c"] },
      slides: { logoPosition: "top-right", logoWidth: 120, footer: "Agency", showSlideNumber: true, titleSize: 48, bodySize: 22 },
    } }],
  },
});
const yes = { unsigned: true, assistantTexts: true };

/** Gives or takes a Workspace's partner features. */
const features = async (workspaceId: string, on: boolean) =>
  setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(workspaceId), { size: null, overrides: on ? ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null })) : [] });

async function setUp(name: string, partner = false) {
  const w = await workspace(name);
  cleanups.push(w.cleanup);
  const owner = w.actor(await w.person("owner"));
  if (partner) await features(w.id, true);
  return { w, owner };
}

/** A partner, and a client that accepted version 1.0.0 of the partner's kit. */
async function installed() {
  const partner = await setUp("Partner", true);
  const client = await setUp("Client");
  const { id: connection } = await addKitConnection(client.owner, await kitCode(partner.owner));
  const offer = await offerKit(partner.owner, connection, kit("1.0.0"));
  const { installId } = await acceptKitOffer(client.owner, offer.id, yes);
  return { partner, client, connection, installId };
}

const themeOf = (installId: number) => db().from("themes").select("id").eq("pack_install_id", installId).single().then((r) => Number(r.data!.id));

describe("Who has which version", () => {
  it("lists a client's version and nothing changed, then a renamed and a removed item in the kit's own words", async () => {
    const { partner, client, connection, installId } = await installed();
    expect(await listKitVersions(partner.owner)).toEqual([{ packId: "partner/agency-kpis", name: "Agency KPIs", clients: [{ connectionId: connection, client: expect.stringContaining("Client"), version: "1.0.0", changed: [] }] }]);

    const theme = await themeOf(installId);
    await db().from("themes").update({ name: "Secret client name" }).eq("id", theme);
    const renamed = await listKitVersions(partner.owner);
    expect(renamed[0].clients[0].changed).toEqual([{ kind: "theme", name: "Agency Theme", removed: false }]);
    expect(JSON.stringify(renamed)).not.toContain("Secret client name");
    expect(JSON.stringify(renamed)).not.toContain(client.w.id);

    await db().from("themes").delete().eq("id", theme);
    expect((await listKitVersions(partner.owner))[0].clients[0].changed).toEqual([{ kind: "theme", name: "Agency Theme", removed: true }]);
  });

  it("is for the partner's Owners and Admins with the partner features alone", async () => {
    const { partner, client, installId } = await installed();
    const member = partner.w.actor(await partner.w.person("member"), "member");
    await expect(listKitVersions(member)).rejects.toThrow();
    await expect(changedKitItems(member, installId)).rejects.toThrow();
    // The client, and another partner, are told nothing about this install.
    await expect(listKitVersions(client.owner)).rejects.toThrow();
    const other = await setUp("Other partner", true);
    expect(await listKitVersions(other.owner)).toEqual([]);
    await expect(changedKitItems(other.owner, installId)).rejects.toThrow();
    await features(partner.w.id, false);
    await expect(listKitVersions(partner.owner)).rejects.toThrow();
    await expect(changedKitItems(partner.owner, installId)).rejects.toThrow();
  });

  it("drops a client once the connection ends", async () => {
    const { partner, client, connection, installId } = await installed();
    await endKitConnection(client.owner, connection);
    expect(await listKitVersions(partner.owner)).toEqual([]);
    await expect(changedKitItems(partner.owner, installId)).rejects.toThrow();
  });

  it("lists no install the client removed, updated from a file, or made itself", async () => {
    const { partner, client, installId } = await installed();
    await updatePackFile(client.owner, installId, kit("1.1.0"), yes);
    expect(await listKitVersions(partner.owner)).toEqual([]);
    await expect(changedKitItems(partner.owner, installId)).rejects.toThrow();
    await uninstallPack(client.owner, installId);
    expect(await listKitVersions(partner.owner)).toEqual([]);
  });
});
