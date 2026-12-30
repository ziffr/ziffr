// Publishing a Pack Draft against the database and the stand-in Marketplace (spec 0073, ticket 9; GLOSSARY: Hand-over,
// Status Key): the file goes as the contract says, the Status Key stays sealed on the server, live, held and refused
// each show on the draft, and nothing is anyone's but the creator's.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { packSha256 } from "@ziffr/pack/marketplace";
import { flowRef } from "@ziffr/pack/carried-flows";
import { handOverFields } from "@ziffr/pack/marketplace-publish";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { marketplaceTransport } from "./marketplace";
import { createFeed } from "./feeds";
import { addPackDraftFeed, packDraftFeeds } from "./pack-draft-feed";
import { addPackDraftFlows, confirmPackDraftValues, packDraftFlows, removePackDraftFlow } from "./pack-draft-flows";
import { savePackDraftMadeFor } from "./pack-draft-made-for";
import { keepPackStatusKey, packPublishing, preparePackHandOver, refreshPackStatus, refreshPackStatuses } from "./pack-draft-publish";
import { PACK_DRAFT_NO_AUTHOR, PACK_DRAFT_SUMMARY } from "./pack-draft-items";
import { readPackDraftClassification, savePackDraftClassification } from "./pack-draft-classification";
import { createPackDraft, listPackDrafts, readPackDraft, replacePackDraft } from "./pack-drafts";
import { keepPublishing, readPublishing } from "./pack-draft-record";
import { PracticeRefused } from "./practice";
import { workspace } from "./test/db-fixtures";
import { marketplaceStandIn } from "./test/marketplace-stand-in";
import { repoFile } from "./test/repo-file";
import { forgetWorkspaceKey, isSealed } from "./workspace-keys";

process.env.ZIFFR_PACK_DRAFTS = "1";
process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 73).toString("base64");

const SITE = "https://ziffr.example.test";
const sales = readFileSync(repoFile("packs/sales-forecast.pack.json"), "utf8");
const real = marketplaceTransport.request;
const before = { ZIFFR_MARKETPLACE: process.env.ZIFFR_MARKETPLACE, ZIFFR_MARKETPLACE_URL: process.env.ZIFFR_MARKETPLACE_URL };
let market = marketplaceStandIn();
let sent: { url: string; body: string }[] = [];

let w: Awaited<ReturnType<typeof workspace>>;
const member = async () => w.actor(await w.person("member"), "member");
type Member = Awaited<ReturnType<typeof member>>;
/** Lets the next question go out at once. */
const later = async (id: string) => { const { error } = await db().from("pack_drafts").update({ status_asked_at: null }).eq("id", id); if (error) throw error; };

/** Says what the draft is made for and ticks that it was looked at, without which nothing is prepared. */
const look = async (actor: Member, id: string) => savePackDraftMadeFor(actor, id, { seen: (await readPackDraft(actor, id)).updatedAt, sizes: ["desktop", "phone"], looked: true });

/** Prepares, hands over as the browser does, and keeps the Status Key the window answers with. */
async function publish(actor: Member, id: string) {
  await look(actor, id);
  const prepared = await preparePackHandOver(actor, id);
  const fields = handOverFields(prepared.file, SITE, prepared.nonce);
  if (!fields.ok) throw new Error(fields.problems[0].message);
  const answer = market.handOver(new URLSearchParams(fields.value).toString(), SITE);
  if (!answer.ok) throw new Error(answer.findings[0].message);
  await keepPackStatusKey(actor, id, { nonce: prepared.nonce, statusKey: answer.statusKey });
  return { prepared, answer, confirm: () => market.confirm(answer.page, answer.setCookie.split(";")[0]) };
}
const shown = async (actor: Member, id: string) => (await listPackDrafts(actor)).find((d) => d.id === id)!;

beforeAll(async () => {
  w = await workspace("Publishing Packs");
  Object.assign(process.env, { ZIFFR_MARKETPLACE: "on", ZIFFR_MARKETPLACE_URL: "https://market.example.com" });
  marketplaceTransport.request = async (url, init) => {
    sent.push({ url: url.href, body: String(init.body) });
    return { ...market.answer(url.pathname.slice(1), String(init.body)), tooBig: false };
  };
});
beforeEach(() => { market = marketplaceStandIn(); sent = []; });
afterAll(async () => {
  marketplaceTransport.request = real;
  for (const [key, value] of Object.entries(before)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  forgetWorkspaceKey(w.id);
  await w.cleanup();
});

describe("publishing a Pack Draft", () => {
  it("shows a held and then a live version, sealed on the server, and the draft takes the published name", async () => {
    const actor = await member();
    const { id } = await createPackDraft(actor, sales);
    const { prepared, answer, confirm } = await publish(actor, id);
    expect(prepared).toMatchObject({ address: "https://market.example.com/publish", id: "unpublished/sales-forecast", version: "1.0.0" });
    // Never published yet, so My Packs offers to continue it.
    expect(await shown(actor, id)).toMatchObject({ published: false, publish: { state: "waiting-for-person", version: "1.0.0" } });

    const { data } = await db().from("pack_drafts").select("publishing, publish_status").eq("id", id).single();
    expect(isSealed(data!.publishing as string) && isSealed(data!.publish_status as string)).toBe(true);
    // The key goes to no browser.
    expect(JSON.stringify(await listPackDrafts(actor))).not.toContain(answer.statusKey);

    confirm();
    market.move(answer.statusKey, { state: "held", reasons: ["A moderator looks at the logo."] });
    expect(await refreshPackStatus(actor, id)).toMatchObject({ state: "held", reasons: ["A moderator looks at the logo."], id: "someone/sales-forecast" });
    expect(sent).toEqual([{ url: "https://market.example.com/v1/publish/status", body: JSON.stringify({ statusKey: answer.statusKey }) }]);
    // Not asked again at once.
    await refreshPackStatus(actor, id);
    expect(sent).toHaveLength(1);

    market.move(answer.statusKey, { state: "published" });
    await later(id);
    expect(await refreshPackStatuses(actor)).toBe(true);
    expect(await shown(actor, id)).toMatchObject({ version: "1.0.0", published: true, publish: { state: "published", id: "someone/sales-forecast" } });
    expect(JSON.parse((await readPackDraft(actor, id)).document).id).toBe("someone/sales-forecast");

    // The next one is a patch under the published id.
    expect(await preparePackHandOver(actor, id)).toMatchObject({ id: "someone/sales-forecast", version: "1.0.1" });
    expect((await shown(actor, id)).published).toBe(true);
    const { data: events } = await db().from("audit_events").select("kind, object_name, details").eq("workspace_id", w.id).eq("kind", "pack.handed_over").eq("actor_id", actor.personId);
    expect(events).toHaveLength(2);
    expect(JSON.stringify(events)).not.toContain(answer.statusKey);
  });

  it("hands over the kept flows with the file that lists them, for the creator alone", async () => {
    const actor = await member();
    const { id } = await createPackDraft(actor, sales);
    await look(actor, id);
    // As n8n exports it, with what no Starter Kit may hold and a value of the author's own.
    const raw = {
      name: "Weekly figures", pinData: { Read: [{ json: { a: 1 } }] }, meta: { instanceId: "abc" }, versionId: "v", connections: {},
      nodes: [
        { id: "1", name: "Read", type: "n8n-nodes-base.httpRequest", credentials: { httpBasicAuth: { id: "1", name: "mine" } }, parameters: { url: "https://api.example.com/deals" } },
        { id: "2", name: "Number", type: "n8n-nodes-base.set", parameters: { assignments: { assignments: [{ id: "a", name: "value", type: "number", value: "17" }] } } },
      ],
    };
    const flows = { "weekly.json": JSON.stringify(raw) };

    const [added] = await addPackDraftFlows(actor, id, flows);
    expect(added.removed.length).toBeGreaterThan(0);
    await expect(addPackDraftFlows(await member(), id, flows)).rejects.toThrow();
    await expect(addPackDraftFlows(actor, id, "weekly.json")).rejects.toThrow(Refused);

    // The author's own value blocks the Hand-over until it is replaced or confirmed.
    const { values, confirmed, fingerprint } = await packDraftFlows(actor, id);
    const number = values.find((v) => v.node === "Number" && v.field === "value")!;
    expect(number.value).toBe("17");
    expect(values.map((v) => v.value)).toEqual(expect.arrayContaining(["Weekly figures", "Read", "https://api.example.com/deals"]));
    expect(confirmed).toBe(false);
    // The flows are sealed in their own column.
    const { data: row } = await db().from("pack_drafts").select("flows").eq("id", id).single();
    expect(row!.flows).toBeTruthy();
    expect(row!.flows).not.toContain("api.example.com");
    await expect(preparePackHandOver(actor, id)).rejects.toThrow(Refused);
    await expect(confirmPackDraftValues(actor, id, {}, "stale")).rejects.toThrow("changed since");
    await expect(confirmPackDraftValues(actor, id, { "a.json#nowhere": "0" }, fingerprint)).rejects.toThrow("not in your automations");
    await confirmPackDraftValues(actor, id, { [number.id]: "0" }, fingerprint);
    expect((await packDraftFlows(actor, id)).confirmed).toBe(true);
    // A draft an earlier release kept and confirmed: cleaned again before it is listed, and to be confirmed again.
    const old = JSON.stringify(raw);
    const oldMark = createHash("sha256").update(JSON.stringify([[added.file, old]])).digest("hex");
    const { publishing: now } = await readPublishing(actor, id);
    await keepPublishing(actor, id, (was) => ({ ...was, publishing: { ...was.publishing, flows: [{ file: added.file, text: old }], flowsConfirmed: oldMark } }));
    const again = await packDraftFlows(actor, id);
    expect(again.confirmed).toBe(false);
    expect(again.values.map((v) => v.value)).not.toContain("mine");
    await expect(preparePackHandOver(actor, id)).rejects.toThrow(Refused);
    await keepPublishing(actor, id, (was) => ({ ...was, publishing: now }));

    const prepared = await preparePackHandOver(actor, id);
    const file = JSON.parse(prepared.file);
    expect(file).toMatchObject({ format: "ziffr.pack/10", ziffr: ">=0.61", flows: [{ file: added.file, sha256: flowRef(prepared.flows[0]).sha256 }] });
    expect(prepared.flows[0].text).not.toMatch(/"17"|credentials|instanceId|pinData/);
    const fields = handOverFields(prepared.file, SITE, prepared.nonce, prepared.flows);
    if (!fields.ok) throw new Error(fields.problems[0].message);
    expect(market.handOver(new URLSearchParams(fields.value).toString(), SITE).ok).toBe(true);

    // They stay with the draft for the next version, until removed.
    expect((await preparePackHandOver(actor, id)).flows).toHaveLength(1);
    await removePackDraftFlow(actor, id, added.file);
    expect((await preparePackHandOver(actor, id)).flows).toEqual([]);
  });

  it("renames a kept flow's file when its workflow name is changed, without a clash", async () => {
    const actor = await member();
    const { id } = await createPackDraft(actor, sales);
    await look(actor, id);
    const flow = (name: string) => JSON.stringify({ name, id: "n8n-1", connections: {}, nodes: [{ name: "Wait", type: "n8n-nodes-base.wait", parameters: {} }] });
    // Two copies of one n8n flow, so their files carry the same mark.
    const added = await addPackDraftFlows(actor, id, { "a.json": flow("Secret margin figures"), "b.json": flow("Acme figures") });
    const { values, fingerprint } = await packDraftFlows(actor, id);
    const names = values.filter((v) => v.field === "name of the workflow");
    await confirmPackDraftValues(actor, id, Object.fromEntries(names.map((v) => [v.id, "Weekly figures"])), fingerprint);
    const kept = await packDraftFlows(actor, id);
    const mark = added[0].file.slice(-11, -5);
    expect(kept.flows.map((f) => f.file).sort()).toEqual([`weekly-figures-${mark}-2.json`, `weekly-figures-${mark}.json`]);
    expect(kept.confirmed).toBe(true);
    // The same export sent again still replaces what was renamed.
    await addPackDraftFlows(actor, id, { "a.json": flow("Secret margin figures") });
    expect((await packDraftFlows(actor, id)).flows.map((f) => f.file)).toEqual([added[0].file]);
  });

  it("takes a Feed with its template, for Owners and Admins only", async () => {
    const owner = w.actor(await w.person("owner"), "owner");
    const { id } = await createPackDraft(owner, sales);
    const feed = await createFeed(owner, "Zz private feed");
    const metric = await w.metric(owner.personId, { name: "Deals won" });
    await w.token(metric.id, feed.id);

    expect(await packDraftFeeds(await member(), (await createPackDraft(await member(), sales)).id).catch(() => [])).toEqual([]);
    expect(await packDraftFeeds(owner, id)).toMatchObject([{ id: feed.id, name: "Zz private feed", metrics: [{ name: "Deals won" }] }]);
    await expect(addPackDraftFeed(owner, id, feed.id, "nonsense")).rejects.toThrow(Refused);
    expect(await addPackDraftFeed(owner, id, feed.id, "hubspot")).toEqual({ metrics: ["Deals won"] });
    const doc = JSON.parse((await readPackDraft(owner, id)).document);
    expect(doc.feeds).toContainEqual({ template: "hubspot", fills: [expect.any(String)] });
    expect((await readPackDraft(owner, id)).document).not.toContain("Zz private feed");
  });

  it("shows what the Marketplace refused", async () => {
    const actor = await member();
    const { id } = await createPackDraft(actor, sales);
    const { answer, confirm } = await publish(actor, id);
    confirm();
    market.move(answer.statusKey, { state: "refused", findings: [{ path: "summary", message: "Says too little." }] });
    await later(id);
    await refreshPackStatus(actor, id);
    expect((await shown(actor, id)).publish).toMatchObject({ state: "refused", findings: [{ path: "summary", message: "Says too little." }] });
    // Nothing can change it, so it is not asked about again.
    await later(id);
    sent = [];
    await refreshPackStatuses(actor);
    expect(sent.filter((r) => r.body.includes(answer.statusKey))).toHaveLength(0);
  });

  it("waits for a release under ziffr/ with the fingerprint of the file held", async () => {
    market = marketplaceStandIn({ handle: "ziffr" });
    const actor = await member();
    const { id } = await createPackDraft(actor, sales);
    const { prepared, confirm } = await publish(actor, id);
    confirm();
    const held = prepared.file.replace("unpublished/", "ziffr/");
    expect(await refreshPackStatus(actor, id)).toMatchObject({ state: "waiting-for-release", fingerprint: packSha256(held) });
  });

  it("keeps a Status Key only for a Hand-over of this draft, and in its shape", async () => {
    const actor = await member();
    const { id } = await createPackDraft(actor, sales);
    await look(actor, id);
    const { nonce } = await preparePackHandOver(actor, id);
    await expect(keepPackStatusKey(actor, id, { nonce: "x".repeat(43), statusKey: "y".repeat(43) })).rejects.toThrow(Refused);
    await expect(keepPackStatusKey(actor, id, { nonce, statusKey: "https://example.com/" })).rejects.toThrow(Refused);
    expect((await shown(actor, id)).publish).toBeNull();
  });

  it("prepares nothing while the draft has problems or the connection is off", async () => {
    const actor = await member();
    const { id } = await createPackDraft(actor, sales);
    const doc = JSON.parse(sales);
    await replacePackDraft(actor, id, JSON.stringify({ ...doc, summary: PACK_DRAFT_SUMMARY }));
    await expect(preparePackHandOver(actor, id)).rejects.toThrow("while it has problems");
    await replacePackDraft(actor, id, JSON.stringify({ ...doc, author: { name: PACK_DRAFT_NO_AUTHOR } }));
    await expect(preparePackHandOver(actor, id)).rejects.toThrow("Name the author of the Starter Kit.");
    await replacePackDraft(actor, id, JSON.stringify({ ...doc, summary: "Call 030 1234567 about the forecast." }));
    await expect(preparePackHandOver(actor, id)).rejects.toThrow("looks like a phone number");
    await replacePackDraft(actor, id, sales);
    await expect(preparePackHandOver(actor, id)).rejects.toThrow("Made for");
    // Whom it is for is answered before anything leaves (spec 0140); the publish screen saves the answers.
    await replacePackDraft(actor, id, JSON.stringify({ ...doc, audience: { functions: ["sales"] } }));
    await look(actor, id);
    await expect(preparePackHandOver(actor, id)).rejects.toThrow("Say who this Starter Kit is for");
    const { updatedAt } = await readPackDraftClassification(actor, id);
    await savePackDraftClassification(actor, id, { seen: updatedAt, functions: ["sales"], any: ["industries", "employeeBands", "segments"] });
    expect((await readPackDraftClassification(actor, id)).missing).toEqual([]);
    await expect(savePackDraftClassification(actor, id, { seen: updatedAt, functions: ["nonsense"] })).rejects.toThrow(Refused);
    await look(actor, id);
    process.env.ZIFFR_MARKETPLACE = "off";
    try {
      expect(await packPublishing(actor)).toBe("off");
      await expect(preparePackHandOver(actor, id)).rejects.toThrow(Refused);
    } finally {
      process.env.ZIFFR_MARKETPLACE = "on";
    }
  });

  it("is the creator's alone, and nothing leaves a Practice Workspace", async () => {
    const actor = await member();
    const { id } = await createPackDraft(actor, sales);
    const owner = w.actor(await w.person("owner"), "owner");
    // One at a time: a promise made before it is awaited rejects with nobody listening.
    for (const call of [() => preparePackHandOver(owner, id), () => refreshPackStatus(owner, id), () => keepPackStatusKey(owner, id, { nonce: "x".repeat(43), statusKey: "y".repeat(43) })]) {
      await expect(call()).rejects.toThrow(Forbidden);
    }
    const practice = await workspace("Practice publishing", { practice: true });
    try {
      const own = practice.actor(await practice.person("owner", { id: practice.practiceFor! }), "owner");
      const draft = await createPackDraft(own, sales);
      expect(await packPublishing(own)).toBe("practice");
      await expect(preparePackHandOver(own, draft.id)).rejects.toThrow(PracticeRefused);
      expect(sent).toHaveLength(0);
    } finally {
      forgetWorkspaceKey(practice.id);
      await practice.cleanup();
    }
  });
});
