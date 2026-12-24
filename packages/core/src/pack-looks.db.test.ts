// App Looks that a Pack brings (spec 0121, ticket #3230), against the real database: added to the saved looks and never
// applied, a failing one left out with its reason, the cap of 20 honoured, updated and uninstalled with the applied one kept.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { addAppLook, appLookOffers, applyAppLook, deleteAppLook, renameAppLook } from "./app-look-choice";
import { db } from "./db";
import { createPackDraftFromWorkspace, packDraftItems } from "./pack-draft-items";
import { exportOptions, exportPack } from "./pack-export";
import { installPackReport, listInstalledPacks, readPackFile } from "./packs";
import { readPackUpdate, readUninstall, uninstallPack, updatePackFile } from "./pack-updates";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function setUp() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ann = await w.person("owner");
  return { w, ann, actor: w.actor(ann) };
}
const yes = { unsigned: true, assistantTexts: true };
const upload = { source: "upload" as const, signed: false };

const look = (colour: string) => ({ light: { "--color-accent": colour, "--color-accent-foreground": "#FFFFFF" }, dark: {} });
// White text on a white ground: the app's validator refuses it, the file's own checks do not.
const unreadable = { light: { "--color-ink": "#FFFFFF", "--color-surface": "#FFFFFF" }, dark: {} };
const kit = (looks: unknown[], version = "1.0.0") => JSON.stringify({
  format: "ziffr.pack/6", id: "sam/looks", name: "Looks", version, summary: "Looks.", author: { name: "Sam" }, license: "CC-BY-4.0", ziffr: ">=0.47",
  contents: { looks },
});
const HARBOUR = { key: "harbour", name: "Harbour", look: look("#0B5563") };
const SLATE = { key: "slate", name: "Slate", look: look("#334155") };
const BAD = { key: "bad", name: "Bad", look: unreadable };
const install = (actor: Parameters<typeof installPackReport>[0], text: string) => installPackReport(actor, text, upload, yes);
const names = async (actor: Parameters<typeof appLookOffers>[0]) => (await appLookOffers(actor)).looks.map((l) => l.name);
const idOf = async (actor: Parameters<typeof appLookOffers>[0], name: string) => (await appLookOffers(actor)).looks.find((l) => l.name === name)!.id;

describe("App Looks in a Pack", () => {
  it("shows them first, adds them to the saved looks and applies none; a failing one is left out with the reason", async () => {
    const { actor } = await setUp();
    const read = await readPackFile(actor, kit([HARBOUR, BAD, SLATE]));
    const items = read.ok ? read.preview.items.flatMap((i) => (i.kind === "look" ? [i] : [])) : [];
    expect(items.map((i) => [i.name, i.look !== null, Boolean(i.skipped)])).toEqual([["Harbour", true, false], ["Slate", true, false], ["Bad", false, true]]);
    const done = await install(actor, kit([HARBOUR, BAD, SLATE]));
    expect(done.looksLeftOut.map((l) => l.name)).toEqual(["Bad"]);
    expect(await names(actor)).toEqual(["Harbour", "Slate"]);
    expect((await appLookOffers(actor)).looks.every((l) => !l.applied)).toBe(true);
    expect((await listInstalledPacks(actor))[0].added).toEqual([{ kind: "look", name: "Harbour" }, { kind: "look", name: "Slate" }]);
  });

  it("is for Owners and Admins", async () => {
    const { w } = await setUp();
    const mo = await w.person("member");
    await expect(install(w.actor(mo, "member"), kit([HARBOUR]))).rejects.toThrow(Forbidden);
    const al = await w.person("admin");
    await install(w.actor(al, "admin"), kit([HARBOUR]));
    expect(await names(w.actor(al, "admin"))).toEqual(["Harbour"]);
  });

  it("numbers a taken name and stops at 20, naming what did not fit", async () => {
    const { actor } = await setUp();
    await addAppLook(actor, "Harbour", look("#111111"));
    for (let i = 0; i < 18; i++) await addAppLook(actor, `Own ${i}`, look("#222222"));
    const read = await readPackFile(actor, kit([HARBOUR, SLATE]));
    expect(read.ok && read.preview.items.flatMap((i) => (i.kind === "look" && i.skipped ? [i.name] : []))).toEqual(["Slate"]);
    const done = await install(actor, kit([HARBOUR, SLATE]));
    expect(done.looksLeftOut).toEqual([{ name: "Slate", reason: expect.stringContaining("at most 20") }]);
    expect(await names(actor)).toContain("Harbour 2");
    expect((await appLookOffers(actor)).looks).toHaveLength(20);
    // What did not fit comes with the next version, once there is room.
    await deleteAppLook(actor, await idOf(actor, "Own 0"));
    await updatePackFile(actor, done.id, kit([HARBOUR, SLATE], "1.1.0"), yes);
    expect(await names(actor)).toContain("Slate");
  });

  it("updates what nobody changed, keeps what was changed and the applied one", async () => {
    const { actor } = await setUp();
    const { id } = await install(actor, kit([HARBOUR, SLATE, { key: "moss", name: "Moss", look: look("#2F5D34") }]));
    await renameAppLook(actor, await idOf(actor, "Slate"), "Our slate");
    await applyAppLook(actor, await idOf(actor, "Moss"));
    const next = kit([{ ...HARBOUR, look: look("#063B46") }, { ...SLATE, look: look("#1E293B") }], "1.1.0");
    const plan = await readPackUpdate(actor, id, next);
    expect(plan.ok && plan.plan.items.map((i) => [i.name, i.outcome])).toEqual([["Harbour", "replace"], ["Our slate", "none"], ["Moss", "unmark"]]);
    await updatePackFile(actor, id, next, yes);
    const after = (await appLookOffers(actor)).looks;
    expect(after.map((l) => [l.name, l.look?.light["--color-accent"]?.toUpperCase(), l.applied])).toEqual([
      ["Harbour", "#063B46", false], ["Our slate", "#334155", false], ["Moss", "#2F5D34", true],
    ]);
  });

  it("keeps an applied look that nobody changed as it is, so no screen changes unannounced", async () => {
    const { actor, w } = await setUp();
    const { id } = await install(actor, kit([HARBOUR]));
    await applyAppLook(actor, await idOf(actor, "Harbour"));
    const applied = async () => (await db().from("workspaces").select("app_look").eq("id", w.id).single()).data?.app_look;
    const before = [(await appLookOffers(actor)).looks, await applied()];
    const next = kit([{ ...HARBOUR, look: look("#063B46") }], "1.1.0");
    const plan = await readPackUpdate(actor, id, next);
    expect(plan.ok && plan.plan.items.map((i) => [i.outcome, i.note])).toEqual([["none", "Applied: kept as it is"]]);
    await updatePackFile(actor, id, next, yes);
    expect([(await appLookOffers(actor)).looks, await applied()]).toEqual(before);
  });

  it("refuses a made-up Admin installing, updating or uninstalling a Pack with looks", async () => {
    const w = await workspace("Made up", { practice: true }); cleanups.push(w.cleanup);
    const real = w.actor(await w.person("owner", { id: w.practiceFor! }));
    const fake = w.actor(await w.madeUp("admin"), "admin");
    const refused = /made-up person cannot change the Workspace's App Looks/;
    await expect(install(fake, kit([HARBOUR]))).rejects.toThrow(refused);
    const { id } = await install(real, kit([HARBOUR]));
    await expect(updatePackFile(fake, id, kit([HARBOUR, SLATE], "1.1.0"), yes)).rejects.toThrow(refused);
    await expect(uninstallPack(fake, id)).rejects.toThrow(refused);
    expect(await names(real)).toEqual(["Harbour"]);
  });

  it("uninstalling removes the Pack's looks, except the applied one and a changed one", async () => {
    const { actor, w } = await setUp();
    await addAppLook(actor, "Ours", look("#222222"));
    const { id } = await install(actor, kit([HARBOUR, SLATE]));
    await applyAppLook(actor, await idOf(actor, "Slate"));
    const plan = await readUninstall(actor, id);
    expect(plan.remove.map((i) => i.name)).toEqual(["Harbour"]);
    expect(plan.keep).toEqual([{ kind: "look", name: "Slate", why: "in use" }]);
    await uninstallPack(actor, id);
    expect(await names(actor)).toEqual(["Ours", "Slate"]);
    const rows = await db().from("app_looks").select("pack_install_id, pack_key").eq("workspace_id", w.id);
    expect(rows.data?.every((r) => r.pack_install_id === null && r.pack_key === null)).toBe(true);
  });
});

describe("making a Starter Kit with saved App Looks", () => {
  afterEach(() => { delete process.env.ZIFFR_PACK_DRAFTS; });
  it("takes the picked looks of this Workspace into the file and into a Pack Draft", async () => {
    process.env.ZIFFR_PACK_DRAFTS = "1";
    process.env.ZIFFR_SECRETS_KEY ||= Buffer.alloc(32, 73).toString("base64");
    const { actor } = await setUp();
    const other = await setUp();
    await addAppLook(actor, "Harbour", look("#0B5563"));
    await addAppLook(actor, "Slate", look("#334155"));
    await addAppLook(other.actor, "Theirs", look("#111111"));
    const picked = (await exportOptions(actor)).looks;
    expect(picked.map((l) => l.name)).toEqual(["Harbour", "Slate"]);
    const theirs = (await exportOptions(other.actor)).looks[0].id;
    const made = await exportPack(actor, { id: "sam/looks", name: "Looks", version: "1.0.0", summary: "Looks.", author: "Sam", license: "CC-BY-4.0" }, { looks: [picked[0].id, theirs] });
    const pack = JSON.parse(made.text) as { format: string; ziffr: string; contents: { looks: { name: string }[] } };
    expect([pack.format, pack.ziffr, pack.contents.looks.map((l) => l.name)]).toEqual(["ziffr.pack/6", ">=0.47", ["Harbour"]]);
    const draft = await createPackDraftFromWorkspace(actor, { name: "Looks", pick: { looks: [picked[0].id, picked[1].id] } });
    expect((await packDraftItems(actor, draft.id)).items.map((i) => [i.kind, i.name])).toEqual([["looks", "Harbour"], ["looks", "Slate"]]);
  });
});
