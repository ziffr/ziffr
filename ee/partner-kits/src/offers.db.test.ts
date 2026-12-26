// Kit Connections and Kit Offers against the real database: who may offer, who accepts, and what each side sees.
import { afterEach, describe, expect, it } from "vitest";
import { auditLog } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { installPackReport, listInstalledPacks } from "@ziffr/core/packs";
import { updatePack } from "@ziffr/core/pack-updates";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { addKitConnection, endKitConnection, kitCode, listKitConnections } from "./connections";
import { acceptKitOffer, declineKitOffer, listKitClients, listKitOffers, offerKit, previewKitOffer, withdrawKitOffer } from "./offers";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });
const yes = { unsigned: true, assistantTexts: true };

const kit = (version: string, id = "partner/agency-kpis") => JSON.stringify({
  format: "ziffr.pack/1", id, name: "Agency numbers", version, author: { name: "Partner" }, license: "MIT", summary: "Numbers for an agency.",
  contents: { metrics: [{ key: "leads", metric: { format: "ziffr.metric/1", name: "Leads", description: "New leads.", period: "month", aggregation: "sum", polarity: "higher" } }] },
});

describe("Kit Offers", () => {
  it("a connected partner offers, only the client installs, and each side sees only the offers", async () => {
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    cleanups.push(await hostedInstallation());
    const p = await workspace("Agency"); cleanups.push(p.cleanup);
    const c = await workspace("Client"); cleanups.push(c.cleanup);
    const partner = p.actor(await p.person("owner"));
    const client = c.actor(await c.person("owner"));
    const member = c.actor(await c.person("member"), "member");

    await expect(kitCode(partner)).rejects.toThrow();
    const overrides = ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null }));
    await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(p.id), { size: null, overrides });
    const code = await kitCode(partner);
    expect(await kitCode(partner)).toBe(code);

    await expect(addKitConnection(member, code)).rejects.toThrow();
    await expect(addKitConnection(client, "AAAAAAAAAAAAAAAA")).rejects.toThrow(/No partner/);
    await expect(addKitConnection(partner, code)).rejects.toThrow(/No partner/);
    const { id, partner: name } = await addKitConnection(client, code.toLowerCase());
    expect(name).toBe("Agency");
    expect((await listKitConnections(client)).map((x) => x.id)).toEqual([id]);

    // Only the partner of the connection offers; a broken file is refused.
    await expect(offerKit(client, id, kit("1.0.0"))).rejects.toThrow();
    await expect(offerKit(partner, id, "{}")).rejects.toThrow(/cannot be offered/);
    const first = await offerKit(partner, id, kit("1.0.0"));
    const second = await offerKit(partner, id, kit("1.0.1"));
    expect((await listKitOffers(client)).map((o) => [o.id, o.partner])).toEqual([[second.id, "Agency"]]);
    expect(await listInstalledPacks(client)).toEqual([]);

    // The partner cannot accept for the client, nor can a Member.
    await expect(acceptKitOffer(partner, second.id, yes)).rejects.toThrow();
    await expect(acceptKitOffer(member, second.id, yes)).rejects.toThrow();
    await expect(acceptKitOffer(client, first.id, yes)).rejects.toThrow(/not waiting/);
    expect((await previewKitOffer(client, second.id)).kind).toBe("install");
    // Without the confirmations nothing is installed and the offer still waits.
    await expect(acceptKitOffer(client, second.id, { unsigned: false, assistantTexts: false })).rejects.toThrow(/Confirm/);
    const { installId } = await acceptKitOffer(client, second.id, yes);
    expect((await listInstalledPacks(client)).map((x) => [x.id, x.version])).toEqual([[installId, "1.0.1"]]);

    // A newer version goes through the ordinary update.
    const third = await offerKit(partner, id, kit("1.1.0"));
    expect((await previewKitOffer(client, third.id)).kind).toBe("update");
    await acceptKitOffer(client, third.id, yes);
    expect((await listInstalledPacks(client))[0].version).toBe("1.1.0");

    const fourth = await offerKit(partner, id, kit("1.2.0"));
    await declineKitOffer(client, fourth.id);
    await expect(withdrawKitOffer(partner, fourth.id)).rejects.toThrow(/not waiting/);
    const clients = await listKitClients(partner);
    expect(clients.map((x) => x.client)).toEqual(["Client"]);
    expect(clients[0].offers.map((o) => o.state).sort()).toEqual(["accepted", "accepted", "declined", "withdrawn"]);
    const files = await db().from("kit_offers").select("file").eq("workspace_id", c.id).not("file", "is", null).throwOnError();
    expect(files.data).toEqual([]);

    // Ziffr's own ids are not a partner's to offer.
    await expect(offerKit(partner, id, kit("1.0.0", "ziffr/agency-kpis"))).rejects.toThrow(/cannot be offered/);

    // A kit the client got elsewhere is not the partner's to update, and after the client's own update neither is its own.
    await installPackReport(client, kit("1.0.0", "other/kit"), { source: "upload", signed: false }, yes);
    const foreign = await offerKit(partner, id, kit("2.0.0", "other/kit"));
    await expect(previewKitOffer(client, foreign.id)).rejects.toThrow(/not from this partner/);
    await expect(acceptKitOffer(client, foreign.id, yes)).rejects.toThrow(/not from this partner/);
    const [own] = (await listInstalledPacks(client)).filter((x) => x.packId === "partner/agency-kpis");
    await updatePack(client, own.id, kit("1.3.0"), { source: "upload", signed: false }, yes);
    await expect(updatePack(client, own.id, kit("1.3.5"), { source: "upload", signed: false }, yes, id)).rejects.toThrow(/no longer installed from this partner/);
    const late = await offerKit(partner, id, kit("1.4.0"));
    await expect(acceptKitOffer(client, late.id, yes)).rejects.toThrow(/not from this partner/);

    // A partner that lost its features is added by nobody and its offers are neither shown nor accepted; the client may
    // still decline, and the partner still withdraw and end.
    const organisation = await organisationIdOf(p.id);
    const features = (list: typeof overrides) => setCloudFeatureOrganisation({ cloud: true } as never, organisation, { size: null, overrides: list });
    await features([overrides[0]]);
    await expect(previewKitOffer(client, late.id)).rejects.toThrow(/not waiting/);
    await expect(acceptKitOffer(client, late.id, yes)).rejects.toThrow(/not waiting/);
    await declineKitOffer(client, late.id);
    await features(overrides);
    const last = await offerKit(partner, id, kit("1.5.0"));
    await features([overrides[1]]);
    await withdrawKitOffer(partner, last.id);
    await endKitConnection(client, id);
    await expect(addKitConnection(client, code)).rejects.toThrow(/No partner/);
    await features(overrides);
    const again = await addKitConnection(client, code);
    await features([]);

    await expect(endKitConnection(member, again.id)).rejects.toThrow();
    await endKitConnection(partner, again.id);
    const log = (await auditLog(client)).events;
    const ended = log.find((e) => e.kind === "kit_connection.ended_by_partner");
    expect([ended?.objectName, ended?.actorId]).toEqual(["Agency", null]);
    for (const kind of ["kit_offer.accepted", "kit_offer.declined"]) expect(log.find((e) => e.kind === kind)?.details.partner).toBe("Agency");
    await features(overrides);
    expect(await listKitClients(partner)).toEqual([]);
    await expect(offerKit(partner, id, kit("1.3.0"))).rejects.toThrow();
    expect((await listInstalledPacks(client)).length).toBe(2);
  });
});
