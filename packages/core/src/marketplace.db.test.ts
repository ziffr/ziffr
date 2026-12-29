// The Marketplace connection against the real database and a stub Marketplace (specs 0030 and 0059, #278, #1193):
// nothing leaves when it is off; searches, files and the update question carry no Workspace and no person; a file is
// taken only with a Signed Statement about it by a trusted key that is not revoked; only the reserve key revokes;
// answers too big or malformed are refused; and updates are asked for the whole Installation at once.
import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { Forbidden } from "./actor";
import { downloadFlow, listAcceptedFlows } from "./kit-flows";
import { checkMarketplaceVersions, findPacks, installFromMarketplace, installLookedAtFromMarketplace, marketplacePackToStart, installMarketplaceSolution, marketplaceReportLinks, marketplaceTransport, marketplaceUpdates, marketplaceWithdrawals, readMarketplacePack, readMarketplaceUpdate, searchMarketplace, updateFromMarketplace, MarketplaceUnavailable } from "./marketplace";
import { installIncludedPack, bundledPacks } from "./included-packs";
import { setWorkspaceProfile } from "./workspace-settings";
import { installPackFile, listInstalledPacks, readPackFile } from "./packs";
import { updatePackFile, uninstallPack } from "./pack-updates";
import { forgetStoredSettings } from "./settings-in-effect";
import { PACK } from "./pack.test";
import { testKeys } from "./test/marketplace-keys";
import { opened, workspace } from "./test/db-fixtures";
import { PACK_ZIFFR_VERSION } from "./ziffr-version";

/** The address of a search for these (encoded) words. */
const search = (q: string) => `https://market.example.com/v1/packs?q=${q}&ziffr=${PACK_ZIFFR_VERSION}`;

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }

const keys = testKeys();
const reserve = testKeys();
const TRUSTED = `signing:${keys.publicKey},reserve:${reserve.publicKey}`;
const NO_THEMES = { ...PACK, contents: { ...PACK.contents, themes: undefined, decks: undefined } };
const V120 = JSON.stringify(NO_THEMES);
const V130 = JSON.stringify({ ...NO_THEMES, version: "1.3.0", summary: "Version 1.3.0." });
type Sent = { method: string; url: string; body?: string };
let sent: Sent[] = [];
let answers: Record<string, () => { status: number; body: string; tooBig?: boolean }> = {};
const real = marketplaceTransport.request;
const env = { ...process.env };

beforeEach(async () => {
  sent = [];
  answers = {
    "GET /v1/packs": () => ({ status: 200, body: JSON.stringify({ packs: [
      { id: "ziffr/saas-metrics", name: "SaaS metrics", summary: "MRR and more.", author: "Ziffr", license: "CC-BY-4.0", version: "1.3.0" },
      { id: "someone/paid", name: "Paid", summary: "Costs money.", author: "Someone", license: "Ziffr-Pack-1.0", version: "1.0.0" },
      { id: "someone/evil", name: "<script>", summary: "x", author: "x", license: "MIT", version: "1.0.0" },
    ] }) }),
    "GET /v1/packs/ziffr/saas-metrics/versions/1.2.0": () => ({ status: 200, body: JSON.stringify(keys.version(V120)) }),
    "GET /v1/packs/ziffr/saas-metrics/versions/1.3.0": () => ({ status: 200, body: JSON.stringify(keys.version(V130)) }),
    "POST /v1/updates": () => ({ status: 200, body: JSON.stringify({ updates: [{ id: "ziffr/saas-metrics", version: "1.3.0" }, { id: "someone/not-installed", version: "9.0.0" }] }) }),
  };
  marketplaceTransport.request = async (url, init) => {
    // Signals (kit-signals.db.test.ts) go out on their own after an install; they are not what these tests count.
    if (url.pathname === "/v1/signals") return { status: 204, body: "", tooBig: false };
    sent.push({ method: init.method, url: url.href, body: init.body });
    const a = answers[`${init.method} ${url.pathname}`];
    return a ? { tooBig: false, ...a() } : { status: 404, body: "", tooBig: false };
  };
  Object.assign(process.env, { ZIFFR_MARKETPLACE: "on", ZIFFR_MARKETPLACE_URL: "https://market.example.com", ZIFFR_MARKETPLACE_PUBLIC_KEY: TRUSTED });
  forgetStoredSettings();
  await db().from("marketplace_checks").delete().eq("only_row", true);
  await db().from("marketplace_versions").delete().neq("pack_id", "");
  await db().from("marketplace_withdrawals").delete().neq("pack_id", "");
  // Only this run's test keys: whatever else the database holds stays.
  await db().from("marketplace_revoked_keys").delete().in("key_id", [keys.id, reserve.id]);
});
afterAll(() => {
  marketplaceTransport.request = real;
  for (const k of ["ZIFFR_MARKETPLACE", "ZIFFR_MARKETPLACE_URL", "ZIFFR_MARKETPLACE_PUBLIC_KEY"]) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
});

describe("the Marketplace connection", () => {
  it("sends nothing when it is off", async () => {
    process.env.ZIFFR_MARKETPLACE = "off";
    const w = await ws(); const ann = await w.person("owner");
    await expect(searchMarketplace(w.actor(ann), "saas")).rejects.toThrow("connection is off");
    await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true })).rejects.toThrow("connection is off");
    expect(await marketplaceUpdates(w.actor(ann))).toEqual([]);
    await checkMarketplaceVersions(true);
    expect(sent).toEqual([]);
  });

  it("lists free Packs whose every field passes, and sends only the search words and Ziffr's version", async () => {
    const w = await ws("Northwind"); const ann = await w.person("owner");
    const found = await searchMarketplace(w.actor(ann), "  saas   metrics ");
    expect(found.map((p) => p.id)).toEqual(["ziffr/saas-metrics"]);
    expect(sent).toEqual([{ method: "GET", url: search("saas%20metrics"), body: undefined }]);
  });

  it("sends the filters and Pack Tag a person chose, only values Ziffr knows, and nothing else", async () => {
    const w = await ws("Northwind"); const ann = await w.person("owner");
    await searchMarketplace(w.actor(ann), "a&industry=saas", { function: "sales", industry: "saas", size: "11-50", customer: "b2b", tag: "B2B SaaS", firstSteps: true });
    expect(sent.at(-1)!.url).toBe(`${search("a%26industry%3Dsaas")}&function=sales&industry=saas&size=11-50&customer=b2b&tag=B2B%20SaaS&firstSteps=true`);
    await searchMarketplace(w.actor(ann), "", { function: "everything", industry: "saas&q=x", size: 12, tag: "<b>", firstSteps: "yes", workspace: w.id } as never);
    expect(sent.at(-1)!.url).toBe(search(""));
  });

  it("keeps what it knows of a listing, drops the rest without dropping the Pack, and features three at most", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const base = { name: "N", summary: "S.", author: "A", license: "MIT", version: "1.0.0" };
    const place = (rank: number) => ({ featured: { rank, line: "Why." } });
    answers["GET /v1/packs"] = () => ({ status: 200, body: JSON.stringify({ packs: [
      { ...base, id: "a/all", description: "Moderated.", audience: { industries: ["saas", "later"], later: ["x"] }, tags: ["Sales", "<b>"], firstSteps: true, topics: ["money", "later"], ...place(2) },
      { ...base, id: "a/odd", description: "<b>x</b>", audience: "all", tags: "Sales", firstSteps: "yes", topics: 1, featured: { rank: 1, line: "See https://evil.example" } },
      { ...base, id: "a/4", ...place(3) }, { ...base, id: "a/1", ...place(1) }, { ...base, id: "a/2", ...place(2) },
    ] }) });
    expect(await searchMarketplace(w.actor(ann), "")).toEqual([
      { ...base, id: "a/all", description: "Moderated.", audience: { industries: ["saas"] }, tags: ["Sales"], firstSteps: true, topics: ["money"], ...place(2) },
      { ...base, id: "a/odd" }, { ...base, id: "a/4" }, { ...base, id: "a/1", ...place(1) }, { ...base, id: "a/2", ...place(2) },
    ]);
  });

  const PACK_ID = "ziffr/saas-metrics";
  /** One daily question, answered with this. */
  const ask = async (answer: object) => { answers["POST /v1/updates"] = () => ({ status: 200, body: JSON.stringify({ updates: [], ...answer }) }); await checkMarketplaceVersions(true); };

  it("installs from a set-up page only the file the page showed", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const { mark } = await marketplacePackToStart(w.actor(ann), PACK_ID, "1.2.0");
    const add = (fileMark?: string) => installLookedAtFromMarketplace(w.actor(ann), PACK_ID, "1.2.0", { assistantTexts: true, fileMark });
    await expect(add()).rejects.toThrow("not the one you looked at");
    await expect(add("0".repeat(64))).rejects.toThrow("not the one you looked at");
    expect(await add(mark)).toBeGreaterThan(0);
  });

  it("accepts a kit's flows only as they were shown", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const version = (url: string | null, of = "1.2.0") => {
      const text = JSON.stringify({ name: "Weekly", nodes: [{ name: "Call", type: "n8n-nodes-base.httpRequest", typeVersion: 4, position: [0, 0], parameters: { url } }], connections: {} });
      const flows = url ? { format: "ziffr.pack/9", ziffr: ">=0.59", flows: [{ file: "weekly.json", sha256: createHash("sha256").update(text).digest("hex") }] } : {};
      const file = JSON.stringify({ ...NO_THEMES, version: of, ...flows });
      answers[`GET /v1/packs/ziffr/saas-metrics/versions/${of}`] = () => ({ status: 200, body: JSON.stringify({ ...keys.version(file), ...(url ? { flows: [{ file: "weekly.json", text }] } : {}) }) });
    };
    version("https://api.example.com/a");
    const read = await readMarketplacePack(w.actor(ann), PACK_ID, "1.2.0");
    const shown = read.flows!.map((f) => `${f.file}:${f.hash}`).join(" ");
    const add = (flows?: string) => installFromMarketplace(w.actor(ann), PACK_ID, "1.2.0", { assistantTexts: true, flows });
    await expect(add()).rejects.toThrow("flows are not confirmed");
    version("https://elsewhere.example.com/b");
    await expect(add(shown)).rejects.toThrow("flows are not confirmed");
    version("https://api.example.com/a");
    const id = await add(shown);
    expect(id).toBeGreaterThan(0);

    // Kept for the Workspace: an Owner reads and downloads them, a Member and another Workspace do not.
    const [kept] = await listAcceptedFlows(w.actor(ann));
    expect(kept).toMatchObject({ packId: PACK_ID, version: "1.2.0", flows: [{ file: "weekly.json", hosts: ["api.example.com"], installed: null }] });
    expect((await downloadFlow(w.actor(ann), kept.offerId, "weekly.json")).text).toContain("https://api.example.com/a");
    const mia = await w.person("member"); const other = await ws(); const zoe = await other.person("owner");
    await expect(downloadFlow(w.actor(mia, "member"), kept.offerId, "weekly.json")).rejects.toThrow(Forbidden);
    await expect(downloadFlow(other.actor(zoe), kept.offerId, "weekly.json")).rejects.toThrow("cannot be downloaded");
    expect(await listAcceptedFlows(other.actor(zoe))).toEqual([]);

    // An update is accepted as shown too, and replaces them.
    version("https://api.example.com/newer", "1.3.0");
    const plan = await readMarketplaceUpdate(w.actor(ann), id, "1.3.0") as { flows?: { file: string; hash: string }[] };
    const newer = plan.flows!.map((f) => `${f.file}:${f.hash}`).join(" ");
    await expect(updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true, flows: shown })).rejects.toThrow("flows are not confirmed");
    await updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true, flows: newer });
    expect((await downloadFlow(w.actor(ann), kept.offerId, "weekly.json")).text).toContain("/newer");

    // A version without flows forgets them.
    version(null, "1.4.0");
    await updateFromMarketplace(w.actor(ann), id, "1.4.0", { assistantTexts: true });
    expect(await listAcceptedFlows(w.actor(ann))).toEqual([]);
  });

  it("keeps what a signed statement says was withdrawn, tells the Workspaces that installed it, and removes nothing", async () => {
    const w = await ws(); const ann = await w.person("owner"); const mia = await w.person("member"); const gus = await w.person("guest");
    const other = await ws(); const zoe = await other.person("owner");
    const id = await installFromMarketplace(w.actor(ann), PACK_ID, "1.2.0", { assistantTexts: true });
    const told = () => marketplaceWithdrawals(w.actor(ann));
    const update = { updates: [{ id: PACK_ID, version: "1.3.0" }] };
    await ask(update);
    expect(await told()).toEqual([]);
    expect(await marketplaceUpdates(w.actor(ann))).toHaveLength(1);
    // Nothing unsigned, no stranger's or untimely key, no other Pack, no changed or malformed statement.
    const good = keys.withdraws(PACK_ID, 10);
    await ask({
      withdrawn: [{ id: PACK_ID, reason: "Unsigned, as before." }],
      withdrawals: [
        { id: PACK_ID, reason: "Unsigned." }, testKeys().withdraws(PACK_ID, 11), reserve.withdraws(PACK_ID, 12), keys.withdraws("someone/not-asked", 13),
        { ...good, statement: good.statement.replace("copied", "stole") }, keys.withdraws(PACK_ID, 14, { reason: "See https://evil.example now." }), keys.withdraws(PACK_ID, 15, { reason: "x".repeat(201) }), null, "no",
      ],
    });
    expect(await told()).toEqual([]);
    await ask({ ...update, withdrawals: [good] });
    expect(await told()).toEqual([{ installId: id, reason: "It copied another Pack." }]);
    // No update is offered for it, though the answer names one, and none can be taken.
    expect(await marketplaceUpdates(w.actor(ann))).toEqual([]);
    await expect(updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true })).rejects.toThrow("withdrew this Starter Kit");
    await expect(installFromMarketplace(other.actor(zoe), PACK_ID, "1.3.0", { assistantTexts: true })).rejects.toThrow("withdrew this Starter Kit");
    expect(await marketplaceWithdrawals(w.actor(mia, "member"))).toHaveLength(1);
    expect(await marketplaceWithdrawals(w.actor(gus, "guest"))).toEqual([]);
    expect(await marketplaceWithdrawals(other.actor(zoe))).toEqual([]);
    // The installed copy stays as it is.
    expect((await listInstalledPacks(w.actor(ann)))[0]).toMatchObject({ version: "1.2.0", source: "marketplace" });
    expect((await db().from("marketplace_withdrawals").select("pack_id, state, sequence")).data).toEqual([{ pack_id: PACK_ID, state: "withdrawn", sequence: 10 }]);
    // Still said with the connection off.
    process.env.ZIFFR_MARKETPLACE = "off";
    expect(await told()).toHaveLength(1);
    process.env.ZIFFR_MARKETPLACE = "on";
    // Updated from a file, it is no longer the Marketplace's Pack.
    await updatePackFile(w.actor(ann), id, JSON.stringify({ ...NO_THEMES, version: "1.4.0" }), { unsigned: true, assistantTexts: true });
    expect(await told()).toEqual([]);
  });

  it("lets only a newer signed statement change a withdrawal: leaving it out or repeating an older one does nothing", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const id = await installFromMarketplace(w.actor(ann), PACK_ID, "1.2.0", { assistantTexts: true });
    const told = async () => (await marketplaceWithdrawals(w.actor(ann))).map((x) => x.installId);
    await ask({ withdrawals: [keys.withdraws(PACK_ID, 10)] });
    for (const answer of [{}, { withdrawals: [] }, { withdrawn: [] }, { withdrawals: [keys.withdraws(PACK_ID, 9, { state: "restored" })] }, { withdrawals: [keys.withdraws(PACK_ID, 10, { state: "restored" })] }, { withdrawals: [{ id: PACK_ID, state: "restored", sequence: 99 }] }]) {
      await ask(answer);
      expect(await told(), JSON.stringify(answer)).toEqual([id]);
    }
    // Of several in one answer, the highest counts.
    await ask({ updates: [{ id: PACK_ID, version: "1.3.0" }], withdrawals: [keys.withdraws(PACK_ID, 11, { state: "restored" }), keys.withdraws(PACK_ID, 10)] });
    expect(await told()).toEqual([]);
    expect(await marketplaceUpdates(w.actor(ann))).toHaveLength(1);
    await ask({ withdrawals: [keys.withdraws(PACK_ID, 10)] });
    expect(await told()).toEqual([]);
    await ask({ withdrawals: [keys.withdraws(PACK_ID, 12)] });
    expect(await told()).toEqual([id]);
    await ask({ withdrawals: [keys.withdraws(PACK_ID, 13, { state: "restored" })] });
    await updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true });
  });

  it("believes no statement of a revoked key, kept or new, and takes the new key's whatever its number", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const id = await installFromMarketplace(w.actor(ann), PACK_ID, "1.2.0", { assistantTexts: true });
    const told = async () => (await marketplaceWithdrawals(w.actor(ann))).map((x) => x.installId);
    const update = { updates: [{ id: PACK_ID, version: "1.3.0" }] };
    await ask({ withdrawals: [keys.withdraws(PACK_ID, 50)] });
    expect(await told()).toEqual([id]);
    await expect(readMarketplacePack(w.actor(ann), PACK_ID, "1.2.0")).rejects.toThrow("withdrew this Starter Kit");
    // Once the revocation is known, with any answer, the kept statement counts no more, in each of the three places.
    answers["GET /v1/packs/ziffr/saas-metrics/versions/1.3.0"] = () => ({ status: 200, body: JSON.stringify({ ...reserve.version(V130), revocations: [reserve.revokes(keys.id)] }) });
    await db().from("marketplace_revoked_keys").upsert({ key_id: keys.id, revoked_by: reserve.id, signed_at: "2026-11-26T09:00:00Z" });
    expect(await told()).toEqual([]);
    await expect(readMarketplacePack(w.actor(ann), PACK_ID, "1.3.0")).resolves.toMatchObject({ ok: true });
    await ask({ ...update, revocations: [reserve.revokes(keys.id)] });
    expect(await marketplaceUpdates(w.actor(ann))).toHaveLength(1);
    // The revoked key says nothing new either.
    await ask({ withdrawals: [keys.withdraws(PACK_ID, 70)] });
    expect(await told()).toEqual([]);
    // Signed again with the reserve key, under a lower number than the revoked key had reached, it counts.
    await ask({ ...update, withdrawals: [reserve.withdraws(PACK_ID, 20)] });
    expect(await told()).toEqual([id]);
    expect(await marketplaceUpdates(w.actor(ann))).toEqual([]);
    await expect(updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true })).rejects.toThrow("withdrew this Starter Kit");
    await ask({ withdrawals: [reserve.withdraws(PACK_ID, 21, { state: "restored" })] });
    expect(await told()).toEqual([]);
    await updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true });
  });

  it("links to the report form on a Preview and for installed Marketplace Packs, only while the connection is on", async () => {
    const w = await ws(); const ann = await w.person("owner"); const mia = await w.person("member"); const gus = await w.person("guest");
    const form = "https://market.example.com/packs/ziffr/saas-metrics/report?version=1.2.0";
    const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
    expect(read.ok && read.preview?.report).toBe(form);
    const id = await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    sent = [];
    expect(await marketplaceReportLinks(w.actor(ann))).toEqual([{ installId: id, address: form }]);
    expect(await marketplaceReportLinks(w.actor(mia, "member"))).toHaveLength(1);
    expect(await marketplaceReportLinks(w.actor(gus, "guest"))).toEqual([]);
    const other = await ws(); const zoe = await other.person("owner");
    expect(await marketplaceReportLinks(other.actor(zoe))).toEqual([]);
    // Updated from a file, it is no longer the Marketplace's Pack.
    await updatePackFile(w.actor(ann), id, JSON.stringify({ ...NO_THEMES, version: "1.4.0" }), { unsigned: true, assistantTexts: true });
    expect(await marketplaceReportLinks(w.actor(ann))).toEqual([]);
    process.env.ZIFFR_MARKETPLACE = "off";
    expect(await marketplaceReportLinks(w.actor(ann))).toEqual([]);
    // A link is only built: nothing goes to the Marketplace.
    expect(sent).toEqual([]);
  });

  it("keeps a listing's mark of a new creator, and only a true one", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const base = { name: "N", summary: "S.", author: "A", license: "MIT", version: "1.0.0" };
    answers["GET /v1/packs"] = () => ({ status: 200, body: JSON.stringify({ packs: [{ ...base, id: "a/new", newCreator: true, more: "ignored" }, { ...base, id: "a/old", newCreator: false }, { ...base, id: "a/odd", newCreator: "yes" }] }) });
    expect(await searchMarketplace(w.actor(ann), "")).toEqual([{ ...base, id: "a/new", newCreator: true }, { ...base, id: "a/old" }]);
    expect(sent.at(-1)!.url).toBe(search(""));
  });

  it("remembers whether the statement says a moderator looked, from the Preview to the installed Pack and its updates", async () => {
    const w = await ws(); const ann = await w.person("owner");
    answers["GET /v1/packs/ziffr/saas-metrics/versions/1.2.0"] = () => ({ status: 200, body: JSON.stringify(keys.version(V120, { reviewed: true })) });
    const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
    expect(read.ok && read.preview?.reviewed).toBe(true);
    const id = await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    expect((await listInstalledPacks(w.actor(ann)))[0].reviewed).toBe(true);
    // The next version's statement says nobody looked: the mark goes with it.
    await updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true });
    expect((await listInstalledPacks(w.actor(ann)))[0]).toMatchObject({ version: "1.3.0", reviewed: false });
  });

  it("installs a Pack whose signature holds, as from the Marketplace, without the upload warning", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
    expect(read.ok && read.preview?.unsigned).toBe(false);
    await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    const [p] = await listInstalledPacks(w.actor(ann));
    expect(p).toMatchObject({ packId: "ziffr/saas-metrics", version: "1.2.0", source: "marketplace", signed: true });
    const events = await opened("audit_events", w.id, (await db().from("audit_events").select("id, details").eq("workspace_id", w.id).eq("kind", "pack.installed")).data, { dropId: true });
    expect(events).toEqual([{ details: { pack: "ziffr/saas-metrics", version: "1.2.0", source: "marketplace", signed: true } }]);
  });

  it("refuses a file whose statement does not hold, a file of another Pack, and answers too big or malformed", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const cases: [string, () => { status: number; body: string; tooBig?: boolean }, string][] = [
      ["a changed file", () => ({ status: 200, body: JSON.stringify({ ...keys.version(V120), file: V120.replace("SaaS", "Evil") }) }), "other than the one it signed"],
      ["another hash", () => ({ status: 200, body: JSON.stringify(keys.version(V120, { sha256: "0".repeat(64) })) }), "other than the one it signed"],
      ["a broken signature", () => ({ status: 200, body: JSON.stringify({ ...keys.version(V120), signature: `${"A".repeat(86)}==` }) }), "signature does not hold"],
      ["the signature alone, as before spec 0059", () => ({ status: 200, body: JSON.stringify({ file: V120, signature: keys.version(V120).signature }) }), "signature does not hold"],
      ["another key", () => ({ status: 200, body: JSON.stringify(testKeys().version(V120)) }), "signature does not hold"],
      ["the reserve key, with nothing revoked", () => ({ status: 200, body: JSON.stringify(reserve.version(V120)) }), "signature does not hold"],
      ["a file with half a character", () => ({ status: 200, body: JSON.stringify(keys.version(V120, {})).replace('"file":"{', '"file":"\\ud800{') }), "does not take"],
      ["a statement about another id", () => ({ status: 200, body: JSON.stringify(keys.version(V120, { id: "ziffr/other" })) }), "other than the one it signed"],
      ["a statement about another version", () => ({ status: 200, body: JSON.stringify(keys.version(V120, { version: "1.3.0" })) }), "other than the one it signed"],
      ["another version, rightly signed", () => ({ status: 200, body: JSON.stringify(keys.version(V130)) }), "another Starter Kit"],
      ["too big", () => ({ status: 200, body: "", tooBig: true }), "more than Ziffr takes"],
      ["not JSON", () => ({ status: 200, body: "<html>" }), "cannot read"],
      ["an error", () => ({ status: 500, body: "{}" }), "not reachable"],
    ];
    for (const [name, answer, message] of cases) {
      answers["GET /v1/packs/ziffr/saas-metrics/versions/1.2.0"] = answer;
      await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true }), name).rejects.toThrow(message);
    }
    await expect(installFromMarketplace(w.actor(ann), "../../etc", "1.2.0", { assistantTexts: true })).rejects.toThrow();
    expect((await db().from("pack_installs").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    const member = await w.person("member");
    await expect(searchMarketplace(w.actor(member, "member"), "x")).rejects.toThrow();
    await expect(searchMarketplace(w.actor(ann), "x")).resolves.toBeDefined();
    await expect(Promise.reject(new MarketplaceUnavailable())).rejects.toBeInstanceOf(MarketplaceUnavailable);
  });

  it("keeps a revocation the reserve key signed, and refuses the revoked key from then on", async () => {
    const w = await ws(); const ann = await w.person("owner");
    const serve = (answer: object) => { answers["GET /v1/packs/ziffr/saas-metrics/versions/1.2.0"] = () => ({ status: 200, body: JSON.stringify(answer) }); };
    const read = () => readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
    // The signing key revoking the reserve key or itself, and a stranger revoking it: none counts.
    serve({ ...keys.version(V120), revocations: [keys.revokes(reserve.id), keys.revokes(keys.id), testKeys().revokes(keys.id), "nonsense"] });
    await expect(read()).resolves.toMatchObject({ ok: true });
    expect((await db().from("marketplace_revoked_keys").select("key_id").in("key_id", [keys.id, reserve.id])).data).toEqual([]);
    // The reserve key's revocation counts for the very answer it comes with.
    serve({ ...keys.version(V120), revocations: [reserve.revokes(keys.id)] });
    await expect(read()).rejects.toThrow("took out of use");
    // Kept: an answer that leaves it out changes nothing, and the reserve key signs now.
    serve(keys.version(V120));
    await expect(read()).rejects.toThrow("took out of use");
    serve(reserve.version(V120));
    await expect(read()).resolves.toMatchObject({ ok: true });
    await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
  });

  it("keeps a revocation that comes with the updates answer", async () => {
    const w = await ws(); const ann = await w.person("owner");
    await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    answers["POST /v1/updates"] = () => ({ status: 200, body: JSON.stringify({ updates: [], revocations: [reserve.revokes(keys.id)] }) });
    await checkMarketplaceVersions(true);
    await expect(readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.3.0")).rejects.toThrow("took out of use");
  });

  it("leaves a Practice Workspace's installs out of the daily question unless somebody there asks (spec 0063)", async () => {
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const me = await p.person("owner", { id: p.practiceFor! });
    await installFromMarketplace(p.actor(me), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    const asked = () => sent.filter((s) => s.method === "POST").flatMap((s) => (JSON.parse(s.body!) as { installed: { id: string }[] }).installed.map((i) => i.id));
    sent = [];
    await checkMarketplaceVersions(true);
    expect(asked()).not.toContain("ziffr/saas-metrics");
    await checkMarketplaceVersions(true, p.id);
    expect(asked()).toContain("ziffr/saas-metrics");
  });

  it("asks for updates once for the whole Installation, with no Workspace or person in it, and updates from the Marketplace", async () => {
    const a = await ws("Alpha Corp"); const b = await ws("Beta Ltd"); const ann = await a.person("owner"); const zoe = await b.person("owner");
    await installFromMarketplace(a.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    await installFromMarketplace(b.actor(zoe), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    sent = [];
    // A page asks in the background; here the question is asked and awaited first, as a page's would have been.
    await checkMarketplaceVersions();
    const ups = await marketplaceUpdates(a.actor(ann));
    expect(ups).toEqual([{ installId: expect.any(Number), version: "1.3.0" }]);
    const posts = sent.filter((s) => s.method === "POST");
    expect(posts).toHaveLength(1);
    const body = JSON.parse(posts[0].body!);
    // Each Pack once, with the oldest version installed anywhere on the Installation.
    expect(body.installed.filter((p: { id: string }) => p.id === "ziffr/saas-metrics")).toHaveLength(1);
    expect(Object.keys(body).sort()).toEqual(["installed", "ziffr"]);
    for (const s of sent) for (const secret of [a.id, b.id, "Alpha", "Beta", ann, zoe]) expect(`${s.url} ${s.body ?? ""}`).not.toContain(secret);
    // Asked once a day: Beta's page asks nothing new.
    await checkMarketplaceVersions();
    expect(await marketplaceUpdates(b.actor(zoe))).toHaveLength(1);
    expect(sent.filter((s) => s.method === "POST")).toHaveLength(1);
    await updateFromMarketplace(a.actor(ann), ups[0].installId, "1.3.0", { assistantTexts: true });
    expect((await listInstalledPacks(a.actor(ann)))[0].version).toBe("1.3.0");
    expect(await marketplaceUpdates(a.actor(ann))).toEqual([]);
    // Updated again from an uploaded file, it is no longer shown as from the Marketplace.
    await updatePackFile(a.actor(ann), ups[0].installId, JSON.stringify({ ...NO_THEMES, version: "1.4.0" }), { unsigned: true, assistantTexts: true });
    expect((await listInstalledPacks(a.actor(ann)))[0]).toMatchObject({ version: "1.4.0", source: "upload", signed: false });
    // The uploaded Pack is not the Marketplace's: it cannot be read against or replaced by one of its versions.
    sent = [];
    await expect(readMarketplaceUpdate(a.actor(ann), ups[0].installId, "1.3.0")).rejects.toThrow("installed from a file");
    await expect(updateFromMarketplace(a.actor(ann), ups[0].installId, "1.3.0", { assistantTexts: true })).rejects.toThrow("installed from a file");
    expect(sent).toEqual([]);
    expect((await listInstalledPacks(a.actor(ann)))[0]).toMatchObject({ version: "1.4.0", source: "upload" });
  });

  it("asks about a Pack that came with Ziffr while the connection is on, and records its update as from the Marketplace (spec 0072)", async () => {
    const w = await ws("Alpha Corp"); const ann = await w.person("owner");
    const installId = await installIncludedPack(w.actor(ann), "ziffr/saas-metrics", { assistantTexts: true });
    const newer = JSON.stringify({ ...NO_THEMES, version: "99.0.0" });
    answers["POST /v1/updates"] = () => ({ status: 200, body: JSON.stringify({ updates: [{ id: "ziffr/saas-metrics", version: "99.0.0" }] }) });
    answers["GET /v1/packs/ziffr/saas-metrics/versions/99.0.0"] = () => ({ status: 200, body: JSON.stringify(keys.version(newer)) });
    sent = [];
    await checkMarketplaceVersions(true);
    expect((JSON.parse(sent[0].body!) as { installed: { id: string }[] }).installed.map((i) => i.id)).toContain("ziffr/saas-metrics");
    expect(await marketplaceUpdates(w.actor(ann))).toEqual([{ installId, version: "99.0.0" }]);
    // Off, only the Pack that comes with this Ziffr offers it a version.
    process.env.ZIFFR_MARKETPLACE = "off"; forgetStoredSettings();
    expect(await marketplaceUpdates(w.actor(ann))).toEqual([]);
    process.env.ZIFFR_MARKETPLACE = "on"; forgetStoredSettings();
    await updateFromMarketplace(w.actor(ann), installId, "99.0.0", { assistantTexts: true });
    expect((await listInstalledPacks(w.actor(ann)))[0]).toMatchObject({ version: "99.0.0", source: "marketplace", signed: true });
  });

  it("finds Packs, suggests those that fit without sending anything of the Workspace, and says when there is no answer", async () => {
    const w = await ws("Northwind"); const ann = await w.person("owner"); const mia = await w.person("member");
    await setWorkspaceProfile(w.actor(ann), { industry: "saas" });
    const pack = (id: string, audience?: object) => ({ id, name: id, summary: "A Pack.", author: "Ziffr", license: "CC-BY-4.0", version: "1.0.0", ...(audience ? { audience } : {}) });
    answers["GET /v1/packs"] = () => ({ status: 200, body: JSON.stringify({ packs: [pack("ziffr/plain"), pack("ziffr/fits", { industries: ["saas"] })] }) });
    expect(await findPacks(w.actor(ann), "")).toMatchObject({ reachable: true, full: false, suggested: [{ id: "ziffr/fits", because: ["industry"] }] });
    // A search or a filter suggests nothing; the request names nothing of the Workspace.
    expect(await findPacks(w.actor(ann), "plain")).toMatchObject({ reachable: true, suggested: [] });
    expect(await findPacks(w.actor(ann), "", { size: "11-50" })).toMatchObject({ reachable: true, suggested: [] });
    expect(sent.map((s) => s.url)).toEqual([search(""), search("plain"), `${search("")}&size=11-50`]);
    // A full answer says so, even when Ziffr takes none of its listings.
    answers["GET /v1/packs"] = () => ({ status: 200, body: JSON.stringify({ packs: Array.from({ length: 50 }, () => ({})) }) });
    expect(await findPacks(w.actor(ann), "")).toEqual({ reachable: true, packs: [], full: true, suggested: [], lines: {} });
    answers["GET /v1/packs"] = () => ({ status: 503, body: "" });
    expect(await findPacks(w.actor(ann), "")).toEqual({ reachable: false });
    await expect(findPacks(w.actor(mia, "member"), "")).rejects.toThrow();
  });

  it("gives the sentence Ziffr ships for its own Packs only, with a search too", async () => {
    const w = await ws("Northwind"); const ann = await w.person("owner");
    const pack = (id: string) => ({ id, name: id, summary: "A long summary.", author: "Someone", license: "CC-BY-4.0", version: "1.0.0" });
    // The same name under another publisher, and one of Ziffr's that did not come with this Ziffr.
    answers["GET /v1/packs"] = () => ({ status: 200, body: JSON.stringify({ packs: [pack("ziffr/finance"), pack("northwind/finance"), pack("ziffr/newer")] }) });
    const line = bundledPacks().get("ziffr/finance")!.pack.setUp!.line;
    expect(line).toBeTruthy();
    for (const query of ["", "finance"]) expect(await findPacks(w.actor(ann), query)).toMatchObject({ lines: { "ziffr/finance": line } });
    const found = await findPacks(w.actor(ann), "");
    expect(found.reachable && Object.keys(found.lines!)).toEqual(["ziffr/finance"]);
  });
});

describe("a partner's priced Starter Kit", () => {
  const PRICED = JSON.stringify({ ...NO_THEMES, format: "ziffr.pack/8", ziffr: ">=0.53", price: { amount: 500, currency: "EUR", per: "once" }, price_description: "Set-up and support.", trial_days: 14 });
  const at = "GET /v1/packs/ziffr/saas-metrics/versions/1.2.0";
  const leads = () => sent.filter((c) => c.url.endsWith("/v1/leads"));
  const NAMED = { partner: "Acme Consulting" };
  const agreed = "Acme Consulting";
  const serve = () => {
    answers[at] = () => ({ status: 200, body: JSON.stringify({ ...keys.version(PRICED, NAMED), partner: "Acme Consulting" }) });
    answers["GET /v1/packs"] = () => ({ status: 200, body: JSON.stringify({ packs: [
      { id: "acme/crm", name: "CRM", summary: "S.", author: "Acme", license: "MIT", version: "1.0.0", price: { amount: 100, currency: "EUR", per: "once" }, priceDescription: "Almost free.", trialDays: 90 },
    ] }) });
  };

  const mark = async (actor: Parameters<typeof readMarketplacePack>[0]) => (await readMarketplacePack(actor, "ziffr/saas-metrics", "1.2.0") as { terms?: { mark: string } }).terms!.mark;

  it("is not locked by an update that adds a price until the new terms are confirmed", async () => {
    const PRICED_130 = JSON.stringify({ ...JSON.parse(PRICED), version: "1.3.0" });
    answers["GET /v1/packs/ziffr/saas-metrics/versions/1.3.0"] = () => ({ status: 200, body: JSON.stringify({ ...keys.version(PRICED_130, NAMED), partner: agreed }) });
    answers["POST /v1/leads"] = () => ({ status: 202, body: "" });
    const w = await ws(); const ann = await w.person("owner", { email: `up-${w.id.slice(0, 8)}@lead.test` });
    const id = await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    const read = await readMarketplaceUpdate(w.actor(ann), id, "1.3.0") as { ok: true; plan: { terms?: { mark: string; trialDays: number } } };
    expect(read.plan.terms?.trialDays).toBe(14);
    expect(read).toHaveProperty("partner", agreed);
    await expect(updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true, terms: read.plan.terms!.mark })).rejects.toThrow("only when you tick");
    await expect(updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true, shareContact: agreed })).rejects.toThrow("has a price");
    expect((await listInstalledPacks(w.actor(ann)))[0]).toMatchObject({ version: "1.2.0" });
    await updateFromMarketplace(w.actor(ann), id, "1.3.0", { assistantTexts: true, shareContact: agreed, terms: read.plan.terms!.mark });
    expect((await listInstalledPacks(w.actor(ann)))[0]).toMatchObject({ version: "1.3.0" });
    expect(leads()).toHaveLength(1);
  });

  it("with several Workspaces needs the terms, posts the agreed lead and is held to its id and version", async () => {
    const entry = (key: string) => ({ key, metric: { format: "ziffr.metric/1", name: key, period: "month", aggregation: "sum", polarity: "higher" } });
    const solution = (version: string) => JSON.stringify({ format: "ziffr.pack/8", id: "ziffr/saas-metrics", version, name: "Teams", summary: "S.", author: { name: "Acme" }, license: "Ziffr-Pack-1.0", ziffr: ">=0.53", price: "on_request", contents: {},
      workspaces: [{ key: "leads", name: "Leads", contents: { metrics: [entry("leads")] } }, { key: "sales", name: "Sales", contents: { metrics: [entry("deals")] } }] });
    await db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }).throwOnError();
    const w = await ws(); const ann = await w.person("owner", { email: `sol-${w.id.slice(0, 8)}@lead.test` });
    cleanups.unshift(async () => {
      const made = await db().from("solution_workspaces").select("workspace_id, solution_installs!inner(workspace_id)").eq("solution_installs.workspace_id", w.id);
      for (const m of made.data ?? []) await db().from("workspaces").delete().eq("id", m.workspace_id);
      await db().from("solution_installs").delete().eq("workspace_id", w.id);
      await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    });
    answers["POST /v1/leads"] = () => ({ status: 202, body: "" });
    // The signed file says another version than the one asked for.
    answers[at] = () => ({ status: 200, body: JSON.stringify({ ...keys.version(solution("9.9.9"), NAMED), partner: "Acme Consulting" }) });
    await expect(installMarketplaceSolution(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { unsigned: false, assistantTexts: true })).rejects.toThrow(MarketplaceUnavailable);
    answers[at] = () => ({ status: 200, body: JSON.stringify({ ...keys.version(solution("1.2.0"), NAMED), partner: "Acme Consulting" }) });
    const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0") as { terms?: { mark: string }; solution?: { marketplace?: { id: string; reviewed: boolean; report: string | null } } };
    expect(read.solution?.marketplace).toMatchObject({ id: "ziffr/saas-metrics", reviewed: false, report: expect.stringContaining("saas-metrics") });
    await expect(installMarketplaceSolution(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { unsigned: false, assistantTexts: true, shareContact: agreed })).rejects.toThrow("has a price");
    expect(leads()).toEqual([]);
    await expect(installMarketplaceSolution(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { unsigned: false, assistantTexts: true, terms: read.terms!.mark })).rejects.toThrow("only when you tick");
    await installMarketplaceSolution(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { unsigned: false, assistantTexts: true, shareContact: agreed, terms: read.terms!.mark });
    expect(leads()).toHaveLength(1);
    // Each Workspace records where its part came from, so a withdrawal reaches it.
    const made = await db().from("solution_workspaces").select("workspace_id, solution_installs!inner(workspace_id)").eq("solution_installs.workspace_id", w.id);
    const rows = await db().from("pack_installs").select("source, signed").in("workspace_id", made.data!.map((m) => m.workspace_id));
    expect(rows.data).toEqual([{ source: "marketplace", signed: true }, { source: "marketplace", signed: true }]);
  });

  it("with several Workspaces keeps its flows for the Workspace that added it", async () => {
    const entry = (key: string) => ({ key, metric: { format: "ziffr.metric/1", name: key, period: "month", aggregation: "sum", polarity: "higher" } });
    const text = JSON.stringify({ name: "Weekly", nodes: [{ name: "Call", type: "n8n-nodes-base.httpRequest", typeVersion: 4, position: [0, 0], parameters: { url: "https://api.example.com/a" } }], connections: {} });
    const file = JSON.stringify({ format: "ziffr.pack/9", id: "ziffr/saas-metrics", version: "1.2.0", name: "Teams", summary: "S.", author: { name: "Acme" }, license: "Ziffr-Pack-1.0", ziffr: ">=0.59", price: "on_request", contents: {},
      workspaces: [{ key: "leads", name: "Leads", contents: { metrics: [entry("leads")] } }, { key: "sales", name: "Sales", contents: { metrics: [entry("deals")] } }],
      flows: [{ file: "weekly.json", sha256: createHash("sha256").update(text).digest("hex") }] });
    await db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }).throwOnError();
    const w = await ws(); const ann = await w.person("owner");
    cleanups.unshift(async () => {
      const made = await db().from("solution_workspaces").select("workspace_id, solution_installs!inner(workspace_id)").eq("solution_installs.workspace_id", w.id);
      for (const m of made.data ?? []) await db().from("workspaces").delete().eq("id", m.workspace_id);
      await db().from("solution_installs").delete().eq("workspace_id", w.id);
      await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    });
    answers["GET /v1/packs/ziffr/saas-metrics/versions/1.2.0"] = () => ({ status: 200, body: JSON.stringify({ ...keys.version(file, NAMED), partner: "Acme Consulting", flows: [{ file: "weekly.json", text }] }) });
    answers["POST /v1/leads"] = () => ({ status: 202, body: "" });
    const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0") as { flows?: { file: string; hash: string }[]; terms?: { mark: string } };
    const add = (flows?: string) => installMarketplaceSolution(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { unsigned: false, assistantTexts: true, terms: read.terms!.mark, shareContact: agreed, flows });
    await expect(add()).rejects.toThrow("flows are not confirmed");
    const done = await add(read.flows!.map((f) => `${f.file}:${f.hash}`).join(" "));
    // Kept once, with the first Workspace it made.
    const kept = await Promise.all(done.workspaces.map((made) => listAcceptedFlows({ ...w.actor(ann), workspaceId: made.id })));
    expect(kept).toMatchObject([[{ packId: "ziffr/saas-metrics", flows: [{ file: "weekly.json" }] }], []]);
    expect(await listAcceptedFlows(w.actor(ann))).toEqual([]);
    // Tied to the first part's install: uninstalling that takes the flows along.
    const first = { ...w.actor(ann), workspaceId: done.workspaces[0].id };
    await uninstallPack(first, (await listInstalledPacks(first))[0].id);
    expect(await listAcceptedFlows(first)).toEqual([]);
  });

  it("is not installed from an uploaded file either without its terms", async () => {
    const w = await ws(); const ann = await w.person("owner");
    await expect(installPackFile(w.actor(ann), PRICED, { unsigned: true, assistantTexts: true })).rejects.toThrow("has a price");
    const read = await readPackFile(w.actor(ann), PRICED) as { ok: true; preview: { terms?: { mark: string } } };
    await installPackFile(w.actor(ann), PRICED, { unsigned: true, assistantTexts: true, terms: read.preview.terms!.mark });
    expect(await listInstalledPacks(w.actor(ann))).toHaveLength(1);
  });

  it("is listed with its price and trial, and installs only with the yes to tell the publisher", async () => {
    serve();
    answers["POST /v1/leads"] = () => ({ status: 202, body: "" });
    const w = await ws(); const ann = await w.person("owner", { email: `list-${w.id.slice(0, 8)}@lead.test` });
    expect((await searchMarketplace(w.actor(ann), ""))[0]).toMatchObject({ id: "acme/crm", trialDays: 90, priceDescription: "Almost free.", priceText: "€1.00 once" });
    const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
    expect(read.ok && read.partner).toBe("Acme Consulting");
    const terms = read.terms!;
    expect(terms).toMatchObject({ price: "€5.00 once", priceDescription: "Set-up and support.", trialDays: 14 });
    // The terms are the signed file's, not what the listing claimed, and nothing installs without them.
    await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: agreed })).rejects.toThrow("has a price");
    await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: agreed, terms: "x".repeat(64) })).rejects.toThrow("has a price");
    // Neither way of installing takes a priced kit without it.
    await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, terms: terms.mark })).rejects.toThrow("only when you tick");
    const guided = await marketplacePackToStart(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
    await expect(guided.install({ assistantTexts: true, terms: terms.mark })).rejects.toThrow("only when you tick");
    expect(await listInstalledPacks(w.actor(ann))).toHaveLength(0);
    expect(leads()).toEqual([]);
    await guided.install({ assistantTexts: true, shareContact: agreed, terms: terms.mark });
    expect(await listInstalledPacks(w.actor(ann))).toHaveLength(1);
    expect(leads()).toHaveLength(1);
  });

  it("sends name and address to the Marketplace only when the person agreed", async () => {
    serve();
    answers["POST /v1/leads"] = () => ({ status: 202, body: "" });
    const w = await ws(); const ann = await w.person("owner", { email: `ann-${w.id.slice(0, 8)}@lead.test` });
    await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: agreed, terms: await mark(w.actor(ann)) });
    const [call] = leads();
    const { data } = await db().from("profiles").select("name, email").eq("id", ann).single();
    expect(JSON.parse(call.body!)).toMatchObject({ id: "ziffr/saas-metrics", name: data!.name, email: data!.email, consent: true, partner: "Acme Consulting" });
    // The last trial day the Workspace was given, not one worked out again.
    const held = await db().from("kit_terms").select("trial_last_day").eq("workspace_id", w.id).single();
    expect(JSON.parse(call.body!).trialEndsOn).toBe(held.data!.trial_last_day);
  });

  it("is not installed for a partner other than the one shown, or one only the unsigned answer names", async () => {
    serve();
    const w = await ws(); const ann = await w.person("owner");
    await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: "Another Firm", terms: await mark(w.actor(ann)) })).rejects.toThrow("only when you tick");
    // A Marketplace that names a partner the statement does not is not believed.
    for (const change of [{}, { partner: "Another Firm" }]) {
      answers[at] = () => ({ status: 200, body: JSON.stringify({ ...keys.version(PRICED, change), partner: "Acme Consulting" }) });
      const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
      expect(read).not.toHaveProperty("partner");
      // Only the signed statement marks a partner: the answer's own word does not.
      expect("fromPartner" in read).toBe("partner" in change);
      await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: agreed, terms: await mark(w.actor(ann)) })).rejects.toThrow("does not say who publishes");
    }
    expect(await listInstalledPacks(w.actor(ann))).toHaveLength(0);
    expect(leads()).toEqual([]);
  });

  it("leaves the yes optional for a free kit of a partner", async () => {
    answers[at] = () => ({ status: 200, body: JSON.stringify({ ...keys.version(JSON.stringify(NO_THEMES), NAMED), partner: agreed }) });
    const w = await ws(); const ann = await w.person("owner");
    await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true });
    expect(await listInstalledPacks(w.actor(ann))).toHaveLength(1);
    expect(leads()).toEqual([]);
  });

  it("offers and sends no lead from a Practice Workspace", async () => {
    serve();
    const w = await workspace("Practice", { practice: true }); cleanups.push(w.cleanup);
    const ann = await w.person("owner", { id: w.practiceFor! });
    const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
    expect(read).not.toHaveProperty("partner");
    // Nobody is offered a lead, and the signed statement's partner is still marked as one.
    expect(read).toHaveProperty("fromPartner", true);
    await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: agreed, terms: await mark(w.actor(ann)) });
    expect(leads()).toEqual([]);
  });

  it("says when the Organisation had the trial, and confirms only those words", async () => {
    serve();
    const w = await ws(); const ann = await w.person("owner");
    const fresh = await mark(w.actor(ann));
    const org = await db().from("workspaces").select("organisation_id").eq("id", w.id).single();
    cleanups.unshift(async () => { await db().from("kit_trials").delete().eq("organisation_id", org.data!.organisation_id).eq("pack_id", "ziffr/saas-metrics"); });
    await db().from("kit_trials").upsert({ organisation_id: org.data!.organisation_id, pack_id: "ziffr/saas-metrics", trial_last_day: "2020-01-01" }).throwOnError();
    const read = await readMarketplacePack(w.actor(ann), "ziffr/saas-metrics", "1.2.0");
    expect(read.terms?.had).toEqual({ lastDay: "2020-01-01", ended: true });
    await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, terms: fresh })).rejects.toThrow("only when you tick");
    await expect(installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: agreed, terms: fresh })).rejects.toThrow("has a price");
    await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: agreed, terms: read.terms!.mark });
  });

  it("installs even when the lead cannot be delivered", async () => {
    serve();
    answers["POST /v1/leads"] = () => { throw new Error("down"); };
    const w = await ws(); const ann = await w.person("owner");
    await installFromMarketplace(w.actor(ann), "ziffr/saas-metrics", "1.2.0", { assistantTexts: true, shareContact: agreed, terms: await mark(w.actor(ann)) });
    expect(await listInstalledPacks(w.actor(ann))).toHaveLength(1);
  });
});
