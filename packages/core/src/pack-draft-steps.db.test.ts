// Steps 2 to 4 of a Pack Draft against the real database (spec 0073, ticket 4; GLOSSARY: Pack Draft, Pack): a Pack is
// made, described, given its set-up questions, tried and downloaded without anyone typing an id or a version; a form
// keeps what it has no field for; a result that does not pass, and a draft saved elsewhere meanwhile, save nothing; the
// creator alone reaches any of it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { checkPack } from "./pack";
import { createPackDraftFromWorkspace } from "./pack-draft-items";
import { savePackDraftMadeFor } from "./pack-draft-made-for";
import { packDraftAbout, packDraftSetUp, previewPackDraft, savePackDraftAbout, savePackDraftSetUp } from "./pack-draft-steps";
import { downloadPackDraft } from "./pack-draft-upload";
import { readPackDraft, replacePackDraft } from "./pack-drafts";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const savedKey = process.env.ZIFFR_SECRETS_KEY;
const savedSwitch = process.env.ZIFFR_PACK_DRAFTS;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => {
  process.env.ZIFFR_PACK_DRAFTS = "1";
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 73).toString("base64");
});
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (savedKey === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = savedKey;
  if (savedSwitch === undefined) delete process.env.ZIFFR_PACK_DRAFTS; else process.env.ZIFFR_PACK_DRAFTS = savedSwitch;
}, 120_000);

/** Ann's draft of one Metric with a value. Ben is an Admin of the same Workspace. */
async function drafted() {
  const w = await workspace("Steps");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const ann = await w.person("owner");
  const ben = await w.person("admin");
  const actor = w.actor(ann);
  const revenue = await w.metric(ann, { name: "Revenue", aggregation: "sum" });
  await w.value(revenue.id, "2026-09-01", 987654.32);
  const { id } = await createPackDraftFromWorkspace(actor, { name: "Board Pack", pick: { metrics: [revenue.id] } });
  return { actor, other: w.actor(ben, "admin"), id };
}

/** What "Tell people" sends back when the person changes nothing but what is given. */
async function about(actor: Parameters<typeof packDraftAbout>[0], id: string, change: Record<string, unknown> = {}) {
  const was = await packDraftAbout(actor, id);
  return { seen: was.updatedAt, name: was.name, summary: was.summary, author: was.author, license: was.license, tags: was.tags, logo: { keep: true }, comesFrom: was.comesFrom, guide: was.guide, ...change };
}

/** What is left to fill in, without the tick under Made for. */
const toFill = async (actor: Parameters<typeof previewPackDraft>[0], id: string) => (await previewPackDraft(actor, id)).problems.filter((p) => p.step !== 4);

describe("steps 2 to 4 of a Pack Draft", () => {
  it("makes, describes, tries and downloads a Pack with no id or version typed", async () => {
    const { actor, id } = await drafted();
    expect((await previewPackDraft(actor, id)).problems.map((p) => p.step)).toContain(2);

    const saved = await savePackDraftAbout(actor, id, await about(actor, id, {
      summary: "What the board reads each month.", author: "Northwind", license: "MIT",
      comesFrom: { revenue: { by: "system", system: "CRM" } }, guide: { whatItsFor: "For the board." },
    }));
    expect(saved).toEqual({ saved: true });

    const asked = await packDraftSetUp(actor, id);
    expect(asked.numbers.map((n) => n.ref)).toEqual(["revenue"]);
    expect(await savePackDraftSetUp(actor, id, { seen: asked.updatedAt, setUp: { line: "A monthly board meeting, prepared.", happens: ["Revenue is asked for"], asks: { revenue: { question: "What is the goal?", name: "Goal", every: "year" } } } })).toEqual({ saved: true });
    expect((await packDraftSetUp(actor, id)).setUp).toMatchObject({ line: "A monthly board meeting, prepared.", asks: { revenue: { name: "Goal" } } });

    const looked = await previewPackDraft(actor, id);
    expect(looked.problems.map((p) => p.step)).toEqual([4]);
    expect(looked.preview?.items.map((i) => i.name)).toEqual(["Revenue"]);
    expect(looked.tried?.pack.name).toBe("Board Pack");

    const file = await downloadPackDraft(actor, id);
    const checked = checkPack(file.document);
    expect(checked.ok ? [] : checked.problems).toEqual([]);
    expect(JSON.parse(file.document)).toMatchObject({ id: "unpublished/board-pack", version: "1.0.0", author: { name: "Northwind" }, license: "MIT", contents: { metrics: [{ comesFrom: { by: "system", system: "CRM" } }] } });
    expect(file.fileName).toBe("board-pack.pack.json");
    expect(file.document).not.toMatch(/987654|@/);
  });

  it("takes no author from the account: a person without a name has nothing of their address in the draft", async () => {
    const w = await workspace("Nameless");
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    // An account without a name is called by the first part of its sign-in address.
    const local = `quill.${w.id.slice(0, 8)}`;
    const nameless = await w.person("owner", { email: `${local}@example.com` });
    await db().from("profiles").update({ name: local }).eq("id", nameless).throwOnError();
    const actor = w.actor(nameless);
    const revenue = await w.metric(nameless, { name: "Revenue", aggregation: "sum" });
    const { id } = await createPackDraftFromWorkspace(actor, { name: "Own Pack", pick: { metrics: [revenue.id] } });
    expect((await readPackDraft(actor, id)).document).not.toMatch(/quill|@|example\.com/);
    expect((await packDraftAbout(actor, id)).author).toBe("");
    // The rest can be saved with the author still empty, and Publish waits for it.
    expect(await savePackDraftAbout(actor, id, await about(actor, id, { summary: "Numbers of my own." }))).toEqual({ saved: true });
    expect((await packDraftAbout(actor, id)).author).toBe("");
    expect(await toFill(actor, id)).toEqual([{ step: 2, message: "Name the author of the Starter Kit.", at: "field-author" }]);
  });

  it("shows no sentence its creator did not write, and does not publish one", async () => {
    const { actor, id } = await drafted();
    expect(await packDraftAbout(actor, id)).toMatchObject({ summary: "", author: "" });
    expect(await savePackDraftAbout(actor, id, await about(actor, id, { author: "Northwind" }))).toEqual({ saved: true });
    expect((await packDraftAbout(actor, id)).summary).toBe("");
    expect(await toFill(actor, id)).toEqual([{ step: 2, message: "Say in one sentence what the Starter Kit is for.", at: "field-summary" }]);
    // Emptied again, it is unfilled again.
    await savePackDraftAbout(actor, id, await about(actor, id, { summary: "For the board." }));
    await savePackDraftAbout(actor, id, await about(actor, id, { summary: "  " }));
    expect((await toFill(actor, id)).map((p) => p.message)).toEqual(["Say in one sentence what the Starter Kit is for."]);
  });

  it("keeps what a form has no field for, and takes out what is left empty", async () => {
    const { actor, id } = await drafted();
    const draft = await readPackDraft(actor, id);
    const doc = JSON.parse(draft.document);
    await replacePackDraft(actor, id, JSON.stringify({ ...doc, author: { name: "Northwind" }, listing: { homepage: "https://northwind.example/pack" } }), { ifUpdatedAt: draft.updatedAt });
    await savePackDraftAbout(actor, id, await about(actor, id, { summary: "Numbers for the board." }));
    let asked = await packDraftSetUp(actor, id);
    await savePackDraftSetUp(actor, id, { seen: asked.updatedAt, setUp: { line: "Prepared for you.", happens: ["Revenue is asked for"] } });
    asked = await packDraftSetUp(actor, id);
    await savePackDraftSetUp(actor, id, { seen: asked.updatedAt, setUp: {} });
    const after = JSON.parse((await readPackDraft(actor, id)).document);
    expect(after).toMatchObject({ summary: "Numbers for the board.", author: { name: "Northwind" }, listing: { homepage: "https://northwind.example/pack" } });
    expect(after.setUp).toBeUndefined();
  });

  it("keeps Pack Tags as typed, tidied, names the ones a Pack may not hold, and takes them out when emptied", async () => {
    const { actor, id } = await drafted();
    const held = async () => JSON.parse((await readPackDraft(actor, id)).document);
    const words = { summary: "Numbers for the board.", author: "Northwind" };
    expect(await savePackDraftAbout(actor, id, await about(actor, id, { ...words, tags: " Finance ,  board   pack, finance" }))).toEqual({ saved: true });
    expect(await held()).toMatchObject({ tags: ["Finance", "board pack"], ziffr: expect.stringMatching(/^>=/) });
    expect((await packDraftAbout(actor, id)).tags).toBe("Finance, board pack");
    expect(checkPack((await downloadPackDraft(actor, id)).document).ok).toBe(true);

    const refused = await savePackDraftAbout(actor, id, await about(actor, id, { tags: "Finance, example.com" }));
    expect(refused.saved ? [] : refused.problems).toEqual([{ field: "tags", message: expect.stringContaining("example.com") }]);
    const many = await savePackDraftAbout(actor, id, await about(actor, id, { tags: "aa, bb, cc, dd, ee, ff" }));
    expect(many.saved ? [] : many.problems.map((p) => p.field)).toEqual(["tags"]);

    await savePackDraftAbout(actor, id, await about(actor, id, { tags: "" }));
    expect((await held()).tags).toBeUndefined();
  });

  it("saves nothing that does not pass, and does not overwrite a draft saved elsewhere", async () => {
    const { actor, id } = await drafted();
    const before = await readPackDraft(actor, id);
    const refused = await savePackDraftAbout(actor, id, await about(actor, id, { name: "", license: "mine", logo: { data: "data:text/html,x" } }));
    expect(refused.saved ? [] : refused.problems.map((p) => p.field)).toEqual(expect.arrayContaining(["name", "license", "logo"]));
    const half = await savePackDraftSetUp(actor, id, { seen: before.updatedAt, setUp: { happens: ["Something happens"] } });
    expect(half.saved ? [] : half.problems.map((p) => p.field)).toContain("line");
    expect(await readPackDraft(actor, id)).toEqual(before);

    const stale = await about(actor, id, { summary: "Mine." });
    await savePackDraftAbout(actor, id, await about(actor, id, { summary: "Saved first." }));
    await expect(savePackDraftAbout(actor, id, stale)).rejects.toThrow(Refused);
    await expect(savePackDraftSetUp(actor, id, { seen: before.updatedAt, setUp: {} })).rejects.toThrow(Refused);
    expect(JSON.parse((await readPackDraft(actor, id)).document).summary).toBe("Saved first.");
  });

  it("holds the tick under Made for to the contents it was given for, and never puts it into the file", async () => {
    const { actor, id } = await drafted();
    const madeFor = async () => (await previewPackDraft(actor, id)).madeFor;
    const tick = async (sizes: unknown, looked: unknown = true) => savePackDraftMadeFor(actor, id, { seen: (await readPackDraft(actor, id)).updatedAt, sizes, looked });
    expect(await madeFor()).toMatchObject({ sizes: [], looked: false });
    for (const sizes of [[], ["watch"], ["phone", "phone"], "phone"]) await expect(tick(sizes)).rejects.toThrow(Refused);
    await expect(tick(["phone"], "yes")).rejects.toThrow(Refused);
    await expect(savePackDraftMadeFor(actor, id, { seen: "2000-01-01T00:00:00Z", sizes: ["phone"], looked: true })).rejects.toThrow(Refused);

    await tick(["phone", "desktop"]);
    expect(await madeFor()).toMatchObject({ sizes: ["desktop", "phone"], looked: true });
    const doc = JSON.parse((await readPackDraft(actor, id)).document);
    expect(doc).toMatchObject({ madeFor: ["desktop", "phone"], ziffr: ">=0.22" });
    expect(doc.looked).toBeUndefined();
    await tick(["desktop", "phone"], false);
    expect((await madeFor()).looked).toBe(false);

    // The first save of "Tell people" writes where each number comes from, which is part of the contents: save it first.
    await savePackDraftAbout(actor, id, await about(actor, id));
    await tick(["phone"]);
    // The name and summary leave it; what the preview shows takes it away, whoever changed the file.
    await savePackDraftAbout(actor, id, await about(actor, id, { summary: "For the board." }));
    expect((await madeFor()).looked).toBe(true);
    await savePackDraftAbout(actor, id, await about(actor, id, { guide: { whatItsFor: "Something else." } }));
    expect(await madeFor()).toMatchObject({ sizes: ["phone"], looked: false });
    expect((await previewPackDraft(actor, id)).problems.map((p) => p.step)).toContain(4);
  });

  it("is its creator's alone, and closed while the switch is off", async () => {
    const { actor, other, id } = await drafted();
    const calls = (as: typeof actor) => [
      () => packDraftAbout(as, id), () => savePackDraftAbout(as, id, {}), () => packDraftSetUp(as, id),
      () => savePackDraftSetUp(as, id, {}), () => previewPackDraft(as, id),
      () => savePackDraftMadeFor(as, id, {}),
    ];
    for (const call of calls(other)) await expect(call()).rejects.toThrow(Forbidden);
    delete process.env.ZIFFR_PACK_DRAFTS;
    for (const call of calls(actor)) await expect(call()).rejects.toThrow(Forbidden);
  });
});
