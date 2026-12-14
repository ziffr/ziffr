// A Pack file from GitHub against the database (spec 0073, ticket 12; GLOSSARY: Pack Draft), with a stand-in for the
// outbound request: a public file imports and is checked again on request, another address sends nothing, a failed read
// says no more than that, and the draft is its creator's alone.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { outboundRequest } from "./outbound-request";
import { PACK_LIMITS } from "./pack";
import { checkPackDraftOnGithub, GITHUB_READS_PER_HOUR, GITHUB_READS_PER_HOUR_ALL, GITHUB_UNREACHABLE, GITHUB_UNREADABLE, importPackDraftFromGithub } from "./pack-draft-github";
import { replacePackDraftFromUpload } from "./pack-draft-upload";
import { createPackDraft, listPackDrafts, readPackDraft } from "./pack-drafts";
import { workspace } from "./test/db-fixtures";
import { repoFile } from "./test/repo-file";
import { forgetWorkspaceKey, isSealed } from "./workspace-keys";

vi.mock("./outbound-request", () => ({ outboundRequest: vi.fn() }));

process.env.ZIFFR_PACK_DRAFTS = "1";
process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 73).toString("base64");

const ADDRESS = "https://github.com/acme/packs/blob/main/sales-forecast.pack.json";
const RAW = "https://raw.githubusercontent.com/acme/packs/main/sales-forecast.pack.json";
const sales = readFileSync(repoFile("packs/sales-forecast.pack.json"), "utf8");
const newer = JSON.stringify({ ...JSON.parse(sales), summary: "A newer summary." }, null, 2);
const fetched = vi.mocked(outboundRequest);
const serve = (body: string, status = 200, tooBig = false) => fetched.mockResolvedValue({ status, body, tooBig });

// The key under which the whole Installation's reads are counted.
const ALL = createHash("sha256").update("ziffr-pack-github:all").digest("hex");
/** Forgets the Installation's count, which every run of these tests adds to. */
async function forgetAllReads() {
  const { error } = await db().from("inbound_requests").delete().eq("key", ALL);
  if (error) throw error;
}

let w: Awaited<ReturnType<typeof workspace>>;
const member = async () => w.actor(await w.person("member"), "member");

beforeAll(async () => {
  w = await workspace("Drafts from GitHub");
  await forgetAllReads();
});
beforeEach(() => {
  fetched.mockReset();
});
afterAll(async () => {
  await forgetAllReads();
  forgetWorkspaceKey(w.id);
  await w.cleanup();
});

/** The stored rows, to show that nothing moved. */
async function rows() {
  const { data, error } = await db().from("pack_drafts").select("*").eq("workspace_id", w.id).order("id");
  if (error) throw error;
  return data;
}

describe("a Pack file from GitHub", () => {
  it("becomes a draft that keeps the address, sealed, and is read from the raw host with the Pack's size limit", async () => {
    const me = await member();
    serve(`﻿${sales}`);
    const done = await importPackDraftFromGithub(me, ADDRESS);
    if (done.kind !== "added") throw new Error(JSON.stringify(done));
    expect(fetched.mock.calls.map(([url, init]) => [url.href, init])).toEqual([[RAW, { method: "GET", maxBytes: PACK_LIMITS.bytes }]]);
    expect(await readPackDraft(me, done.id)).toMatchObject({ document: sales, githubAddress: ADDRESS });
    expect((await listPackDrafts(me))[0]).toMatchObject({ id: done.id, fromGithub: true });
    expect(JSON.stringify(await listPackDrafts(me))).not.toContain("github.com");
    const row = (await rows()).find((r) => r.id === done.id)!;
    expect(isSealed(row.github_address as string)).toBe(true);
    expect(row.github_address).not.toContain("acme");
  });

  it("is checked again only on request, listing the changes, and replaces the draft by the same step as an upload", async () => {
    const me = await member();
    serve(sales);
    const done = await importPackDraftFromGithub(me, ADDRESS);
    if (done.kind !== "added") throw new Error(JSON.stringify(done));
    serve(newer);
    fetched.mockClear();
    await readPackDraft(me, done.id);
    await listPackDrafts(me);
    expect(fetched).not.toHaveBeenCalled();
    const before = await rows();
    const { offer, text } = await checkPackDraftOnGithub(me, done.id);
    expect(fetched.mock.calls.map(([url]) => url.href)).toEqual([RAW]);
    if (offer.kind !== "compared") throw new Error(offer.kind);
    expect(offer.changes).toEqual([{ change: "changed", part: "About the Starter Kit", name: "Summary", takesOut: [] }]);
    expect(await rows()).toEqual(before);
    await replacePackDraftFromUpload(me, done.id, text, offer.seen);
    expect(await readPackDraft(me, done.id)).toMatchObject({ document: newer, githubAddress: ADDRESS });
  });

  it("with problems makes no draft and changes none", async () => {
    const me = await member();
    serve(sales);
    const done = await importPackDraftFromGithub(me, ADDRESS);
    if (done.kind !== "added") throw new Error(JSON.stringify(done));
    const before = await rows();
    serve("{ not a pack");
    expect((await importPackDraftFromGithub(me, ADDRESS)).kind).toBe("problems");
    const checked = await checkPackDraftOnGithub(me, done.id);
    expect(checked).toMatchObject({ offer: { kind: "problems" }, text: "" });
    expect(await rows()).toEqual(before);
  });

  it("that cannot be read says no more than that", async () => {
    const me = await member();
    const before = await rows();
    for (const [status, body, tooBig] of [[404, "Not Found", false], [301, "", false], [500, "secret words", false], [200, "", true], [200, "a�b", false]] as const) {
      serve(body, status, tooBig);
      await expect(importPackDraftFromGithub(me, ADDRESS)).rejects.toThrow(new Refused(GITHUB_UNREADABLE).message);
    }
    fetched.mockRejectedValue(new Error("private address 10.0.0.1"));
    await expect(importPackDraftFromGithub(me, ADDRESS)).rejects.toThrow(new Refused(GITHUB_UNREACHABLE).message);
    expect(await rows()).toEqual(before);
  });

  it("is asked for nothing with another address, by anyone else, with the switch off, or for a draft from a file", async () => {
    const me = await member();
    serve(sales);
    const done = await importPackDraftFromGithub(me, ADDRESS);
    if (done.kind !== "added") throw new Error(JSON.stringify(done));
    const { id: uploaded } = await createPackDraft(me, sales);
    const before = await rows();
    fetched.mockClear();
    await expect(importPackDraftFromGithub(me, "https://evil.test/a.json")).rejects.toThrow(Refused);
    await expect(createPackDraft(me, sales, {}, "https://evil.test/a.json")).rejects.toThrow(Refused);
    await expect(checkPackDraftOnGithub(me, uploaded)).rejects.toThrow(Refused);
    await expect(checkPackDraftOnGithub(w.actor(await w.person("owner"), "owner"), done.id)).rejects.toThrow(Forbidden);
    await expect(importPackDraftFromGithub(w.actor(await w.person("guest"), "guest"), ADDRESS)).rejects.toThrow(Forbidden);
    process.env.ZIFFR_PACK_DRAFTS = "0";
    try {
      await expect(importPackDraftFromGithub(me, ADDRESS)).rejects.toThrow(Forbidden);
      await expect(checkPackDraftOnGithub(me, done.id)).rejects.toThrow(Forbidden);
    } finally {
      process.env.ZIFFR_PACK_DRAFTS = "1";
    }
    expect(fetched).not.toHaveBeenCalled();
    expect(await rows()).toEqual(before);
  });

  it(`is read at most ${GITHUB_READS_PER_HOUR} times an hour for one person`, async () => {
    const me = await member();
    serve("", 404);
    for (let i = 0; i < GITHUB_READS_PER_HOUR; i++) await expect(importPackDraftFromGithub(me, ADDRESS)).rejects.toThrow(new Refused(GITHUB_UNREADABLE).message);
    fetched.mockClear();
    await expect(importPackDraftFromGithub(me, ADDRESS)).rejects.toThrow(/in the last hour/);
    expect(fetched).not.toHaveBeenCalled();
    await expect(importPackDraftFromGithub(await member(), ADDRESS)).rejects.toThrow(new Refused(GITHUB_UNREADABLE).message);
  });

  it(`is read at most ${GITHUB_READS_PER_HOUR_ALL} times an hour for the whole Installation`, async () => {
    await forgetAllReads();
    const { error } = await db().from("inbound_requests").insert(Array.from({ length: GITHUB_READS_PER_HOUR_ALL - 1 }, () => ({ key: ALL })));
    if (error) throw error;
    serve("", 404);
    await expect(importPackDraftFromGithub(await member(), ADDRESS)).rejects.toThrow(new Refused(GITHUB_UNREADABLE).message);
    fetched.mockClear();
    await expect(importPackDraftFromGithub(await member(), ADDRESS)).rejects.toThrow(new Refused(GITHUB_UNREACHABLE).message);
    expect(fetched).not.toHaveBeenCalled();
  });
});
