// Remote Clients against the database (GLOSSARY: Remote Client, spec 0005 T18): who may keep one, that the key is sealed and
// never listed, what is taken from the other Installation's answer, and that calls only leave for public https addresses.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { outboundRequest } from "@ziffr/core/outbound-request";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { addKitVersion, listKitLibrary } from "./library";
import { addRemoteClient, checkRemoteClient, listRemoteClients, offerToRemoteClient, remoteTransport, removeRemoteClient, MAX_REMOTE_CALLS_PER_DAY } from "./remote-clients";

const KEY = "test-key-".repeat(4);
const offer = { id: "offer-1", packId: "partner/kit", name: "Kit", version: "1.0.0", state: "open", offeredAt: "2026-12-26T10:00:00Z", decidedAt: null };
const answer = (status: number, value: unknown) => ({ status, body: JSON.stringify(value), tooBig: false, retryAfter: null });
let sent: { url: string; method: string; auth: string }[] = [];
let reply = answer(200, { items: [offer] });
const cleanups: (() => Promise<void>)[] = [];
const kit = JSON.stringify({
  format: "ziffr.pack/1", id: "partner/kit", name: "Kit", version: "1.0.0", author: { name: "Agency" }, license: "MIT", summary: "The numbers an agency starts with.",
  contents: { metrics: [{ key: "leads", metric: { format: "ziffr.metric/1", name: "Leads", description: "Leads in the month.", period: "month", aggregation: "sum", polarity: "higher" } }] },
});

async function partner(features = true) {
  const w = await workspace("Partner");
  cleanups.push(w.cleanup);
  if (features) await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(w.id), { size: null, overrides: ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null })) });
  return { w, owner: w.actor(await w.person("owner")), member: w.actor(await w.person("member"), "member") };
}

beforeEach(async () => {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  process.env.ZIFFR_SECRETS_KEY ||= Buffer.alloc(32, 7).toString("base64");
  cleanups.push(await hostedInstallation());
});

function fake() {
  sent = [];
  reply = answer(200, { items: [offer] });
  remoteTransport.send = (async (url: URL, init: { method: string; headers: Record<string, string> }) => {
    sent.push({ url: String(url), method: init.method, auth: init.headers.authorization });
    return reply;
  }) as unknown as typeof outboundRequest;
}
afterEach(async () => {
  remoteTransport.send = outboundRequest;
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0).reverse()) await c();
});

describe("Remote Clients", () => {
  it("keeps the key sealed, never lists it, and takes only offer facts from the answer", async () => {
    fake();
    const { owner } = await partner();
    reply = answer(200, { items: [{ ...offer, name: "Ki\ud800t", secret: "nothing", values: [1] }] }); // a lone surrogate the database would refuse
    const { id } = await addRemoteClient(owner, { name: "Far Co", address: "https://far.example.com/", key: KEY });
    expect(sent).toEqual([{ url: "https://far.example.com/api/v1/kit-offers", method: "GET", auth: `Bearer ${KEY}` }]);
    const row = (await db().from("partner_remote_clients").select("sealed_key").eq("id", id).single().throwOnError()).data;
    expect(row!.sealed_key).not.toContain(KEY);
    const listed = await listRemoteClients(owner);
    expect(JSON.stringify(listed)).not.toContain(KEY);
    expect(listed[0]).toMatchObject({ name: "Far Co", address: "https://far.example.com", problem: null });
    expect(Object.keys(listed[0].offers[0]).sort()).toEqual(["decidedAt", "id", "name", "offeredAt", "packId", "state", "version"]);
    expect(listed[0].offers[0].name).toBe("Kit");
    const log = (await db().from("audit_events").select("kind, details").eq("workspace_id", owner.workspaceId).throwOnError()).data;
    expect(log!.map((l) => l.kind)).toContain("kit_client.added");
    expect(JSON.stringify(log)).not.toContain(KEY);
  });

  it("is for Owners and Admins of a Workspace with the partner features, and each keeps to its own", async () => {
    fake();
    const a = await partner(), b = await partner(), plain = await partner(false);
    const input = { name: "Far Co", address: "https://far.example.com", key: KEY };
    await expect(addRemoteClient(a.member, input)).rejects.toThrow(Forbidden);
    await expect(addRemoteClient(plain.owner, input)).rejects.toThrow();
    const { id } = await addRemoteClient(a.owner, input);
    expect(await listRemoteClients(b.owner)).toEqual([]);
    await expect(checkRemoteClient(b.owner, id)).rejects.toThrow(Forbidden);
    await expect(removeRemoteClient(b.owner, id)).rejects.toThrow(Forbidden);
    await expect(removeRemoteClient(a.member, id)).rejects.toThrow(Forbidden);
    await removeRemoteClient(a.owner, id);
    expect(await listRemoteClients(a.owner)).toEqual([]);
  });

  it("says so when the client revoked the key, and offers a version of its own library only", async () => {
    fake();
    const { owner } = await partner();
    const { id } = await addRemoteClient(owner, { name: "Far Co", address: "https://far.example.com", key: KEY });
    reply = answer(401, { error: { message: "do not show this" } });
    expect(await checkRemoteClient(owner, id)).toEqual({ problem: "key_refused" });
    expect((await listRemoteClients(owner))[0].problem).toBe("key_refused");
    await expect(offerToRemoteClient(owner, "00000000-0000-4000-8000-000000000000", id)).rejects.toThrow(Forbidden);
    reply = answer(200, { items: [{ ...offer, state: "other" }] });
    expect(await checkRemoteClient(owner, id)).toEqual({ problem: "refused" });

    await addKitVersion(owner, kit);
    const version = (await listKitLibrary(owner))[0].versions[0].id;
    reply = answer(201, { ...offer, id: "offer-2" });
    expect(await offerToRemoteClient(owner, version, id)).toMatchObject({ packId: "partner/kit", state: "open" });
    expect(sent.at(-1)).toMatchObject({ method: "POST" });
    expect((await listRemoteClients(owner))[0]).toMatchObject({ problem: null, offers: [{ id: "offer-2", state: "open" }, { id: "offer-1", state: "withdrawn" }] });
  });

  it("refuses addresses that are not public https ones, before anything is sent", async () => {
    fake();
    const { owner } = await partner();
    for (const address of ["http://far.example.com", "https://127.0.0.1", "https://localhost", "https://10.0.0.5", "https://user:pw@far.example.com", "https://far.example.com/path", "https://far.example.com/?q=1"]) {
      await expect(addRemoteClient(owner, { name: "Far Co", address, key: KEY })).rejects.toThrow();
    }
    expect(sent).toEqual([]);
  });

  it("stops at the daily limit", async () => {
    fake();
    const { owner } = await partner();
    const { id } = await addRemoteClient(owner, { name: "Far Co", address: "https://far.example.com", key: KEY });
    await db().from("partner_remote_calls").update({ calls: MAX_REMOTE_CALLS_PER_DAY }).eq("workspace_id", owner.workspaceId).throwOnError();
    await expect(checkRemoteClient(owner, id)).rejects.toThrow(/a day/);
    expect(sent).toHaveLength(1);
  });
});
