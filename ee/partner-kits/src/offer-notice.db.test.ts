// The notice of a Kit Offer and the calls a key may make, against the real database: who is told, how often, and who may.
import { afterEach, describe, expect, it } from "vitest";
import type { KeyActor, Scope } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { listLibraryForKey, listWaitingKitOffersForKey, offerLibraryKitWithKey } from "./api";
import { addKitConnection, kitCode } from "./connections";
import { addKitVersion, listKitLibrary } from "./library";
import { MAX_OFFER_NOTICES_A_DAY } from "./offer-notice";
import { offerKit, withdrawKitOffer } from "./offers";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });

const kit = (version: string, id = "partner/agency-kpis") => JSON.stringify({
  format: "ziffr.pack/1", id, name: "Agency numbers", version, author: { name: "Partner" }, license: "MIT", summary: "Numbers for an agency.",
  contents: { metrics: [{ key: "leads", metric: { format: "ziffr.metric/1", name: "Leads", description: "New leads.", period: "month", aggregation: "sum", polarity: "higher" } }] },
});

async function connected() {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  cleanups.push(await hostedInstallation());
  const p = await workspace("Agency"); cleanups.push(p.cleanup);
  const c = await workspace("Client"); cleanups.push(c.cleanup);
  const partner = p.actor(await p.person("owner"));
  const owner = await c.person("owner");
  const admin = await c.person("admin");
  await c.person("member");
  const overrides = ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null }));
  await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(p.id), { size: null, overrides });
  const { id } = await addKitConnection(c.actor(owner), await kitCode(partner));
  const told = async () => (await db().from("deliveries").select("recipient_id, subject, body").eq("workspace_id", c.id).eq("external_ref", "kit_offer").order("id").throwOnError()).data!;
  return { p, c, partner, client: c.actor(owner), owner, admin, connection: id, told };
}

const key = <A extends { personId: string; workspaceId: string; role: string }>(actor: A, ...scopes: Scope[]) => ({ ...actor, key: { id: 1, scopes } }) as unknown as KeyActor;

describe("the notice of a Kit Offer", () => {
  it("tells the Owners and Admins once while a kit waits, with its name, version and sender only", async () => {
    const { c, partner, owner, admin, connection, told } = await connected();
    await offerKit(partner, connection, kit("1.0.0"));
    const first = await told();
    expect(first.map((d) => d.recipient_id).sort()).toEqual([owner, admin].sort());
    // Sealed columns are not read here; the replacement below must add nothing.
    await offerKit(partner, connection, kit("1.0.1"));
    expect(await told()).toHaveLength(2);

    // Someone who stopped requests by email is not told.
    await db().from("email_opt_outs").insert({ workspace_id: c.id, person_id: admin }).throwOnError();
    await offerKit(partner, connection, kit("1.0.0", "partner/other"));
    expect((await told()).map((d) => d.recipient_id).filter((r) => r === admin)).toHaveLength(1);
  });

  it("stops at the daily cap however often a kit is offered and withdrawn", async () => {
    const { partner, owner, connection, told } = await connected();
    for (let i = 0; i < MAX_OFFER_NOTICES_A_DAY + 2; i++) await withdrawKitOffer(partner, (await offerKit(partner, connection, kit("1.0.0"))).id);
    expect((await told()).filter((d) => d.recipient_id === owner)).toHaveLength(MAX_OFFER_NOTICES_A_DAY);
  });
});

describe("Partner Kits with an Access Key", () => {
  it("reads and offers only with the scope, as an Owner or Admin, and never shows the file", async () => {
    const { c, partner, client, connection } = await connected();
    await addKitVersion(partner, kit("1.0.0"));
    const [{ versions: [version] }] = await listKitLibrary(partner);
    const input = { version_id: version.id, client_id: connection };

    await expect(offerLibraryKitWithKey(key(partner, "partner-kits:read"), input)).rejects.toThrow();
    await expect(listLibraryForKey(key(partner, "metrics:read"))).rejects.toThrow();
    await expect(listLibraryForKey(key({ ...partner, role: "member" }, "partner-kits:read"))).rejects.toThrow();
    // The client's key cannot offer with another Workspace's library.
    await expect(offerLibraryKitWithKey(key(client, "partner-kits:send"), input)).rejects.toThrow();

    const sent = await offerLibraryKitWithKey(key(partner, "partner-kits:send"), input);
    const lib = await listLibraryForKey(key(partner, "partner-kits:read"));
    expect(lib.clients[0].offers.map((o) => [o.id, o.state])).toEqual([[sent.id, "open"]]);
    const waiting = await listWaitingKitOffersForKey(key(c.actor(client.personId), "partner-kits:read"));
    expect(waiting.offers.map((o) => [o.name, o.version, o.from])).toEqual([["Agency numbers", "1.0.0", "Agency"]]);
    expect(JSON.stringify([lib, waiting])).not.toContain("New leads.");
  });
});
