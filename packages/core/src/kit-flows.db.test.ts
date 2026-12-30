// The flows beside a Starter Kit (GLOSSARY: Starter Kit, Kit Offer; spec 0005), against the database: who sees them, who
// accepts and downloads them, and what the release job's key is told and may report.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAccessKey } from "./access-keys";
import type { Actor, KeyActor } from "./actor";
import { db } from "./db";
import { flowHash } from "@ziffr/pack";
import { setCloudFeatureOrganisation } from "./feature-access";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";
import { downloadFlow, keyKitFlows, listAcceptedFlows, reportKitFlows, waitingOfferFlows } from "./kit-flows";
import { offerKitWithKey } from "./kit-offers-by-key";
import { acceptKitOffer, declineKitOffer } from "./kit-offers";
import { updatePackFile } from "./pack-updates";
import { installPackReport } from "./packs";

const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(40); cleanups.push(await hostedInstallation()); });
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });

const kit = (version = "1.0.0") => ({
  format: "ziffr.pack/1", id: "acme/sales", name: "Sales", version, author: { name: "Acme" }, license: "MIT", summary: "Sales numbers.",
  contents: { metrics: [{ key: "won", metric: { format: "ziffr.metric/1", name: "Won deals", description: "Deals won.", period: "month", aggregation: "sum", polarity: "higher" } }] },
});
const flow = (url = "https://api.example.com/deals") => ({
  name: "Weekly deals",
  nodes: [{ name: "Fetch", type: "n8n-nodes-base.httpRequest", typeVersion: 4, position: [0, 0], parameters: { url } }],
  connections: {},
});
const offer = (version = "1.0.0", flows: Record<string, unknown> = { "weekly.json": flow() }) => ({ pack: kit(version), flows });
const yes = { unsigned: true, assistantTexts: true, flows: true };

async function setUp() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = w.actor(await w.person("owner"), "owner");
  await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(owner.workspaceId), { size: null, overrides: [{ key: "kit_tools", value: true, reason: "test", endsAt: null }] });
  const makeKey = async (by: Actor = owner) => {
    const { id } = await createAccessKey(by, { name: "Repository", scopes: ["kits:offer"], expiresOn: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10) });
    return { ...by, key: { id: String(id), scopes: ["kits:offer"] } } satisfies KeyActor;
  };
  return { w, owner, key: await makeKey(), makeKey };
}

/** Flows as an earlier install from the Marketplace left them. */
const older = (workspaceId: string) => db().from("pack_flows").insert({ workspace_id: workspaceId, pack_id: "acme/sales", name: "Sales", version: "0.9.0", flows: [{ file: "old.json", text: JSON.stringify(flow()), hash: "b".repeat(64) }] }).throwOnError();
const rows = async (workspaceId: string) => (await db().from("pack_flows").select("pack_id").eq("workspace_id", workspaceId)).data;

describe("flows beside a kit", () => {
  it("shows the flows of an accepted Kit Offer, not the older ones from the Marketplace", async () => {
    const { owner, key } = await setUp();
    const sent = await offerKitWithKey(key, offer());
    await older(owner.workspaceId);
    await acceptKitOffer(owner, sent.id, yes);
    expect(await rows(owner.workspaceId)).toEqual([]);
    expect((await listAcceptedFlows(owner))[0].flows.map((f) => f.file)).toEqual(["weekly.json"]);
  });

  it("forgets the Marketplace's flows when the kit is updated from a file", async () => {
    const { owner } = await setUp();
    const { id } = await installPackReport(owner, JSON.stringify(kit()), { source: "upload", signed: false }, { unsigned: true, assistantTexts: true });
    await older(owner.workspaceId);
    await updatePackFile(owner, id, JSON.stringify(kit("1.1.0")), { unsigned: true, assistantTexts: true });
    expect(await rows(owner.workspaceId)).toEqual([]);
  });

  it("lets the release job ask and report only with Kit Tools, while offering needs none", async () => {
    const { owner, key } = await setUp();
    await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(owner.workspaceId), { size: null, overrides: [] });
    await expect(offerKitWithKey(key, offer())).resolves.toMatchObject({ state: "open" });
    await expect(keyKitFlows(key, { pack: "acme/sales", version: "1.0.0" })).rejects.toThrow();
    await expect(reportKitFlows(key, { pack: "acme/sales", version: "1.0.0", installed: [] })).rejects.toThrow();
  });

  it("shows the Owner or Admin what each flow does before accepting, and nobody else", async () => {
    const { w, owner, key } = await setUp();
    const sent = await offerKitWithKey(key, offer());
    const shown = (await waitingOfferFlows(owner))[sent.id];
    expect(shown).toMatchObject([{ file: "weekly.json", name: "Weekly deals", nodeTypes: ["n8n-nodes-base.httpRequest"], hosts: ["api.example.com"] }]);
    expect(JSON.stringify(shown)).not.toContain("/deals");
    await expect(waitingOfferFlows(w.actor(await w.person("member"), "member"))).rejects.toThrow();
    await expect(acceptKitOffer(owner, sent.id, { unsigned: true, assistantTexts: true })).rejects.toThrow(/flows/);
    const other = await setUp();
    expect(await waitingOfferFlows(other.owner)).toEqual({});
    await expect(downloadFlow(owner, sent.id, "weekly.json")).rejects.toThrow();
  });

  it("refuses flows that fail the kit check or are no flow files", async () => {
    const { key } = await setUp();
    await expect(offerKitWithKey(key, offer("1.0.0", { "weekly.json": { ...flow(), pinData: { A: [] } } }))).rejects.toThrow();
    await expect(offerKitWithKey(key, offer("1.0.0", { "weekly.json": { ...flow(), staticData: { last: 1 } } }))).rejects.toThrow();
    await expect(offerKitWithKey(key, offer("1.0.0", { "../weekly.json": flow() }))).rejects.toThrow();
    await expect(offerKitWithKey(key, offer("1.0.0", { "weekly.txt": flow() }))).rejects.toThrow();
    await expect(offerKitWithKey(key, offer("1.0.0", { "weekly.json": "not json" }))).rejects.toThrow();
  });

  it("takes a flow with login references and web address ids, and keeps neither", async () => {
    const { owner, key } = await setUp();
    const node = { ...flow().nodes[0], webhookId: "stack-hook-id", credentials: { httpBasicAuth: { id: "1", name: "Login" } } };
    const sent = await offerKitWithKey(key, offer("1.0.0", { "weekly.json": { ...flow(), nodes: [node] } }));
    await acceptKitOffer(owner, sent.id, yes);
    const { data } = await db().from("kit_offers").select("flows").eq("id", sent.id).single();
    expect(JSON.stringify(data!.flows)).not.toMatch(/credentials|httpBasicAuth|Login|webhookId|stack-hook-id/);
    expect((await downloadFlow(owner, sent.id, "weekly.json")).text).not.toMatch(/credentials|httpBasicAuth|Login|webhookId|stack-hook-id/);
  });

  it("keeps a flow compact, hands it out indented, and holds the limits on what would be kept", async () => {
    const { owner, key } = await setUp();
    const sent = await offerKitWithKey(key, offer());
    await acceptKitOffer(owner, sent.id, yes);
    const { data } = await db().from("kit_offers").select("flows").eq("id", sent.id).single();
    expect((data!.flows as { text: string }[])[0].text).not.toContain("\n");
    expect((await downloadFlow(owner, sent.id, "weekly.json")).text).toContain('\n  "name"');
    // Numbers that are short as sent and long as kept: within the limit on the way in, over it as stored.
    const long = `{"name":"Long","nodes":[{"name":"A","type":"n8n-nodes-base.set","typeVersion":3,"parameters":{"values":[${Array(30_000).fill("1e20").join(",")}]}}],"connections":{}}`;
    await expect(offerKitWithKey(key, offer("2.0.0", { "long.json": long }))).rejects.toThrow(/KB|MB/);
  });

  it("lets the Owner download accepted flows, and only in their own Workspace", async () => {
    const { w, owner, key } = await setUp();
    const sent = await offerKitWithKey(key, offer());
    await acceptKitOffer(owner, sent.id, yes);
    expect((await listAcceptedFlows(owner))[0].flows[0]).toMatchObject({ file: "weekly.json", installed: null });
    expect(JSON.parse((await downloadFlow(owner, sent.id, "weekly.json")).text).name).toBe("Weekly deals");
    await expect(downloadFlow(owner, sent.id, "other.json")).rejects.toThrow();
    await expect(downloadFlow(w.actor(await w.person("member"), "member"), sent.id, "weekly.json")).rejects.toThrow();
    await expect(listAcceptedFlows(w.actor(await w.person("member"), "member"))).rejects.toThrow();
    const other = await setUp();
    await expect(downloadFlow(other.owner, sent.id, "weekly.json")).rejects.toThrow();
  });

  it("keeps, shows and hands out only what would be installed", async () => {
    const { owner, key } = await setUp();
    const sent = await offerKitWithKey(key, offer("1.0.0", { "weekly.json": { ...flow(), settings: { executionOrder: "v1", callerPolicy: "any" }, tags: ["x"] } }));
    await acceptKitOffer(owner, sent.id, yes);
    const { text } = await downloadFlow(owner, sent.id, "weekly.json");
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(["connections", "name", "nodes", "settings"]);
    expect(JSON.parse(text).settings).toEqual({ executionOrder: "v1" });
    expect((await keyKitFlows(key, { pack: "acme/sales", version: "1.0.0" })).flows[0].hash).toBe(await flowHash(JSON.parse(text), "weekly.json"));
  });

  it("tells the sending key the state and hashes, and keeps what it reports", async () => {
    const { owner, key, makeKey } = await setUp();
    const ask = (by: KeyActor, version = "1.0.0") => keyKitFlows(by, { pack: "acme/sales", version });
    expect((await ask(key)).state).toBe("none");
    const sent = await offerKitWithKey(key, offer());
    expect(await ask(key)).toEqual({ state: "waiting", flows: [], installed: [] });
    const report = { pack: "acme/sales", version: "1.0.0", installed: [{ file: "weekly.json", result: "installed", workflowId: "wf1", hash: "a".repeat(64) }] };
    await expect(reportKitFlows(key, report)).rejects.toThrow();
    await acceptKitOffer(owner, sent.id, yes);
    const state = await ask(key);
    expect(state.state).toBe("accepted");
    expect(state.flows).toEqual([{ file: "weekly.json", hash: expect.stringMatching(/^[a-f0-9]{64}$/) }]);
    // Another key of the same Workspace learns nothing of it and may report nothing.
    const second = await makeKey();
    expect((await ask(second)).state).toBe("none");
    await expect(reportKitFlows(second, report)).rejects.toThrow();
    await expect(reportKitFlows(key, { ...report, installed: [{ ...report.installed[0], file: "other.json" }] })).rejects.toThrow();
    await expect(reportKitFlows(key, { ...report, installed: [{ ...report.installed[0], hash: "nope" }] })).rejects.toThrow();
    await reportKitFlows(key, report);
    await reportKitFlows(key, { ...report, installed: [{ file: "weekly.json", result: "changed" }] });
    expect((await ask(key)).installed).toEqual([{ file: "weekly.json", workflowId: "wf1", hash: "a".repeat(64) }]);
    expect((await listAcceptedFlows(owner))[0].flows[0].installed?.result).toBe("changed");
    const events = await db().from("audit_events").select("id").eq("workspace_id", owner.workspaceId).eq("kind", "kit_offer.flows_reported");
    expect(events.data).toHaveLength(1);
  });

  it("drops the flows of a declined offer and calls a superseded one replaced", async () => {
    const { owner, key } = await setUp();
    const first = await offerKitWithKey(key, offer());
    await declineKitOffer(owner, first.id);
    const kept = await db().from("kit_offers").select("flows").eq("id", first.id).single();
    expect(kept.data?.flows).toBeNull();
    expect((await keyKitFlows(key, { pack: "acme/sales", version: "1.0.0" })).state).toBe("declined");
    const second = await offerKitWithKey(key, offer("1.1.0"));
    await acceptKitOffer(owner, second.id, yes);
    await offerKitWithKey(key, offer("1.2.0"));
    expect((await keyKitFlows(key, { pack: "acme/sales", version: "1.1.0" })).state).toBe("accepted");
  });
});
