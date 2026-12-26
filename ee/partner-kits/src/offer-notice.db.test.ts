// The notice of a Kit Offer and the calls a key may make, against the real database: who is told, how often, and who may.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Actor, KeyActor, Scope } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import * as deliveries from "@ziffr/core/deliveries";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { listLibraryForKey, listWaitingKitOffersForKey, offerLibraryKitWithKey } from "./api";
import { addKitConnection, kitCode } from "./connections";
import { addKitVersion, listKitLibrary } from "./library";
import { MAX_OFFER_NOTICES_A_DAY, MAX_OFFER_NOTICES_A_DAY_ALL } from "./offer-notice";
import { offerKit, withdrawKitOffer } from "./offers";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });

const kit = (version: string, id = "partner/agency-kpis") => JSON.stringify({
  format: "ziffr.pack/1", id, name: "Agency numbers", version, author: { name: "Partner" }, license: "MIT", summary: "Numbers for an agency.",
  contents: { metrics: [{ key: "leads", metric: { format: "ziffr.metric/1", name: "Leads", description: "New leads.", period: "month", aggregation: "sum", polarity: "higher" } }] },
});

async function connected(names: { partner?: string; client?: string } = {}) {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  cleanups.push(await hostedInstallation());
  const p = await workspace(names.partner ?? "Agency"); cleanups.push(p.cleanup);
  const c = await workspace(names.client ?? "Client"); cleanups.push(c.cleanup);
  const partner = p.actor(await p.person("owner"));
  const owner = await c.person("owner");
  const admin = await c.person("admin");
  await c.person("member");
  await asPartner(p.id);
  const { id } = await addKitConnection(c.actor(owner), await kitCode(partner));
  const told = async () => (await db().from("deliveries").select("recipient_id, subject, body").eq("workspace_id", c.id).like("external_ref", "kit_offer:%").order("id").throwOnError()).data!;
  return { p, c, partner, client: c.actor(owner), owner, admin, connection: id, told };
}

async function asPartner(workspaceId: string) {
  const overrides = ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null }));
  await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(workspaceId), { size: null, overrides });
}

/** One more partner of the same client. */
async function anotherPartner(client: Actor) {
  const p = await workspace("Studio"); cleanups.push(p.cleanup);
  await asPartner(p.id);
  const partner = p.actor(await p.person("owner"));
  return { partner, connection: (await addKitConnection(client, await kitCode(partner))).id };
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

  it("counts each partner by itself, with a cap on all together", async () => {
    const { partner, client, owner, connection, told } = await connected();
    const toOwner = async () => (await told()).filter((d) => d.recipient_id === owner).length;
    const partners = [{ partner, connection }];
    const full = MAX_OFFER_NOTICES_A_DAY_ALL / MAX_OFFER_NOTICES_A_DAY;
    for (let i = 0; i <= full; i++) {
      const p = partners[i] ?? (await anotherPartner(client));
      for (let n = 0; n <= MAX_OFFER_NOTICES_A_DAY; n++) await withdrawKitOffer(p.partner, (await offerKit(p.partner, p.connection, kit("1.0.0"))).id);
      expect(await toOwner()).toBe(Math.min(i + 1, full) * MAX_OFFER_NOTICES_A_DAY);
    }
  });

  it("drops a web address from the sender's and the client's names", async () => {
    const { partner, connection } = await connected({ partner: "Agency acme-pay.com/verify", client: "evil.example Client" });
    // The words are sealed in the table: read them as the recipient gets them.
    const spy = vi.spyOn(deliveries, "deliverNotice").mockResolvedValue(undefined);
    cleanups.push(async () => spy.mockRestore());
    await offerKit(partner, connection, kit("1.0.0"));
    const said = spy.mock.calls.map(([, n]) => `${n.subject}\n${n.text}`);
    expect(said[0]).toContain("Agency offers you a Starter Kit\nAgency offers Client the Starter Kit");
    expect(said.join()).not.toMatch(/acme-pay|evil\.example/);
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
