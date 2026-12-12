// Pack Drafts out and in against the database (spec 0073, ticket 2; GLOSSARY: Pack Draft): the Sales forecast Pack comes
// back as it went in, a broken file changes nothing, and nothing replaces a draft that changed since it was compared.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { comparePackDraftUpload, downloadPackDraft, replacePackDraftFromUpload, uploadPackDraft } from "./pack-draft-upload";
import { createPackDraft, listPackDrafts, readPackDraft, replacePackDraft } from "./pack-drafts";
import { workspace } from "./test/db-fixtures";
import { repoFile } from "./test/repo-file";
import { forgetWorkspaceKey } from "./workspace-keys";

process.env.ZIFFR_PACK_DRAFTS = "1";
process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 73).toString("base64");

const sales = readFileSync(repoFile("packs/sales-forecast.pack.json"), "utf8");
const other = (change: (p: Record<string, unknown>) => void) => {
  const p = JSON.parse(sales) as Record<string, unknown>;
  change(p);
  return JSON.stringify(p, null, 2);
};
const newer = other((p) => { p.summary = "A newer summary."; });

let w: Awaited<ReturnType<typeof workspace>>;
let mine: ReturnType<typeof w.actor>;
let owner: ReturnType<typeof w.actor>;

beforeAll(async () => {
  w = await workspace("Draft files");
  mine = w.actor(await w.person("member"), "member");
  owner = w.actor(await w.person("owner"), "owner");
});
afterAll(async () => {
  forgetWorkspaceKey(w.id);
  await w.cleanup();
});

/** The stored rows, to show that nothing moved. */
async function rows() {
  const { data, error } = await db().from("pack_drafts").select("*").eq("workspace_id", w.id).order("id");
  if (error) throw error;
  return data;
}

describe("downloading and uploading a Pack Draft", () => {
  it("round-trips the Sales forecast Pack unchanged", async () => {
    const up = await uploadPackDraft(mine, sales);
    if (up.kind !== "added") throw new Error(JSON.stringify(up));
    const file = await downloadPackDraft(mine, up.id);
    expect(file).toEqual({ document: sales, fileName: "sales-forecast.pack.json" });

    const before = await rows();
    const offer = await comparePackDraftUpload(mine, up.id, file.document);
    if (offer.kind !== "compared") throw new Error(offer.kind);
    expect(offer).toMatchObject({ changes: [], unlisted: "nothing" });
    expect(await replacePackDraftFromUpload(mine, up.id, file.document, offer.seen)).toEqual({ kind: "replaced" });
    expect(await rows()).toEqual(before);
  });

  it("changes nothing for a broken file and names each problem with its line", async () => {
    const { id } = await createPackDraft(mine, sales);
    const { updatedAt } = await readPackDraft(mine, id);
    const before = await rows();
    for (const broken of [sales.slice(0, 500), other((p) => { p.version = "soon"; }), "x".repeat(1024 * 1024 + 1)]) {
      for (const answer of [
        await uploadPackDraft(mine, broken),
        await comparePackDraftUpload(mine, id, broken),
        await replacePackDraftFromUpload(mine, id, broken, updatedAt),
      ]) {
        if (answer.kind !== "problems") throw new Error(answer.kind);
        expect(answer.problems.length).toBeGreaterThan(0);
      }
    }
    const bad = await comparePackDraftUpload(mine, id, other((p) => { p.version = "soon"; }));
    expect(bad.kind === "problems" && bad.problems.find((p) => p.path === "version")?.line).toBeGreaterThan(0);
    expect(await rows()).toEqual(before);
  });

  it("replaces a draft with the compared file, and not once the draft has changed since", async () => {
    const { id } = await createPackDraft(mine, sales);
    const offer = await comparePackDraftUpload(mine, id, newer);
    if (offer.kind !== "compared") throw new Error(offer.kind);
    expect(offer.changes).toEqual([{ change: "changed", part: "About the Starter Kit", name: "Summary", takesOut: [] }]);

    const meanwhile = other((p) => { p.summary = "Saved in between."; });
    await replacePackDraft(mine, id, meanwhile);
    await expect(replacePackDraftFromUpload(mine, id, newer, offer.seen)).rejects.toThrow(Refused);
    // The condition is in the write itself, too.
    await expect(replacePackDraft(mine, id, newer, { ifUpdatedAt: offer.seen })).rejects.toThrow(Refused);
    await expect(replacePackDraftFromUpload(mine, id, newer, "now")).rejects.toThrow(Refused);
    expect((await readPackDraft(mine, id)).document).toBe(meanwhile);

    const again = await comparePackDraftUpload(mine, id, newer);
    if (again.kind !== "compared") throw new Error(again.kind);
    await replacePackDraftFromUpload(mine, id, newer, again.seen);
    expect((await readPackDraft(mine, id)).document).toBe(newer);
  });

  it("forgets where an item came from once the file changes it", async () => {
    const [kept, rewritten] = (JSON.parse(sales) as { contents: { metrics: { key: string }[] } }).contents.metrics.map((m) => m.key);
    const { id } = await createPackDraft(mine, sales, { [kept]: "metric:1", [rewritten]: "metric:2" });
    const next = other((p) => {
      const { metrics } = p.contents as { metrics: { key: string; metric: { description?: string } }[] };
      metrics.find((m) => m.key === rewritten)!.metric.description = "Written by hand.";
    });
    const offer = await comparePackDraftUpload(mine, id, next);
    if (offer.kind !== "compared") throw new Error(offer.kind);
    expect(await replacePackDraftFromUpload(mine, id, next, offer.seen)).toEqual({ kind: "replaced" });
    expect((await readPackDraft(mine, id)).takenFrom).toEqual({ [kept]: "metric:1" });
  });

  it("never replaces a draft with another Pack; that file becomes a new draft", async () => {
    const { id } = await createPackDraft(mine, sales);
    const another = other((p) => { p.id = "ziffr/another"; });
    const offer = await comparePackDraftUpload(mine, id, another);
    expect(offer).toMatchObject({ kind: "other-pack", id: "ziffr/another", draftPackId: JSON.parse(sales).id });
    const { updatedAt } = await readPackDraft(mine, id);
    await expect(replacePackDraftFromUpload(mine, id, another, updatedAt)).rejects.toThrow(Refused);
    const count = (await listPackDrafts(mine)).length;
    expect((await uploadPackDraft(mine, another)).kind).toBe("added");
    expect((await listPackDrafts(mine)).length).toBe(count + 1);
    expect((await readPackDraft(mine, id)).document).toBe(sales);
  });

  it("is refused for anyone else, and when Pack Drafts are off", async () => {
    const { id } = await createPackDraft(mine, sales);
    const { updatedAt } = await readPackDraft(mine, id);
    const before = await rows();
    await expect(downloadPackDraft(owner, id)).rejects.toThrow(Forbidden);
    await expect(comparePackDraftUpload(owner, id, newer)).rejects.toThrow(Forbidden);
    await expect(replacePackDraftFromUpload(owner, id, newer, updatedAt)).rejects.toThrow(Forbidden);
    await expect(uploadPackDraft(w.actor(await w.person("guest"), "guest"), sales)).rejects.toThrow(Forbidden);
    process.env.ZIFFR_PACK_DRAFTS = "0";
    try {
      await expect(uploadPackDraft(mine, sales)).rejects.toThrow(Forbidden);
      await expect(downloadPackDraft(mine, id)).rejects.toThrow(Forbidden);
      await expect(comparePackDraftUpload(mine, id, newer)).rejects.toThrow(Forbidden);
      await expect(replacePackDraftFromUpload(mine, id, newer, updatedAt)).rejects.toThrow(Forbidden);
    } finally {
      process.env.ZIFFR_PACK_DRAFTS = "1";
    }
    expect(await rows()).toEqual(before);
  });
});
