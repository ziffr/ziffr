// A dry run and `expectLive` against the local database (GLOSSARY: Showcase Version; spec 0102 ticket 5): a dry run changes no row, tells
// built / rebuilt / unchanged as the real apply later does, and an apply that expects another live Version changes nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packBundle } from "@ziffr/showcase";
import { db } from "./db";
import { showcasePartners } from "./test/showcase-fixtures";
import { dryRunShowcase } from "./showcase-dry-run";
import { showcaseJobTick } from "./showcase-job";
import { teardownShowcase } from "./showcase-runner";
import { showcaseRunnerActor } from "./showcase-runner-actor";
import { createShowcase, showcaseIdForRunner } from "./showcase-service";
import { queueShowcaseJob, ShowcaseConflict, uploadShowcase } from "./showcase-upload";
import { ShowcaseRefused } from "./showcase-switch";

let fx: Awaited<ReturnType<typeof showcasePartners>>;
const A = () => fx.A.admin;
const NAME = "drydemo";
const file = (label: string, slugs = ["w1"]) => ({ format: "ziffr.showcase/1", organisation: { name: "Dry" }, meta: { label, version: "1.0" }, workspaces: slugs.map((slug) => ({ slug, name: `Workspace ${slug}`, metrics: [{ id: "sales", name: `Sales ${label}` }] })) });
const json = (v: unknown) => packBundle(new Map([["showcase.json", new TextEncoder().encode(JSON.stringify(v))]]), "json");
const uuid = async () => ((await db().from("showcases").select("id").eq("name", NAME).eq("partner_id", fx.A.id).single()).data!.id as string);
/** The number of rows in every table an upload, an apply or a Version writes to, for this Showcase. */
async function rows() {
  const id = await uuid();
  const n = async (t: string) => (await db().from(t).select("*", { count: "exact", head: true }).eq("showcase_uuid", id)).count;
  return [await n("showcase_versions"), await n("showcase_jobs"), await n("showcase_bundles"), await n("showcase_version_bundles")];
}
async function drain(id: string) {
  for (let i = 0; i < 60; i++) {
    const row = await db().from("showcase_jobs").select("state").eq("id", id).maybeSingle();
    if (!row.data || !["queued", "running"].includes(row.data.state as string)) return row.data?.state ?? "gone";
    await showcaseJobTick();
  }
  throw new Error("the job did not end");
}

beforeAll(async () => {
  fx = await showcasePartners();
  await db().from("showcase_partners").update({ max_uploads_per_hour: 1000, max_builds_per_hour: 1000, max_showcases: 50 }).eq("id", fx.A.id);
  await createShowcase(A(), NAME);
}, 60_000);
afterAll(async () => {
  const id = await showcaseIdForRunner(A(), NAME).catch(() => null);
  if (id) await teardownShowcase(await showcaseRunnerActor(), id).catch(() => undefined);
  await fx.cleanup();
}, 120_000);

describe("a dry run", () => {
  it("says built for a new Workspace, writes nothing, and the real apply then does the same", async () => {
    await uploadShowcase(A(), NAME, json(file("One")), "application/json");
    const before = await rows();
    const dry = await dryRunShowcase(A(), NAME, null);
    expect(dry).toMatchObject({ ok: true, wouldApply: true, fromStoredFile: true, live: null, newVersion: true, workspaces: [{ slug: "w1", action: "built" }] });
    expect(JSON.stringify(dry)).not.toMatch(/"id"/);
    const sent = await dryRunShowcase(A(), NAME, { bytes: json(file("One", ["w1", "w2"])), contentType: "application/json" });
    expect(sent).toMatchObject({ ok: true, fromStoredFile: false, workspaces: [{ slug: "w1", action: "built" }, { slug: "w2", action: "built" }] });
    expect(await rows()).toEqual(before);
    expect(await drain((await queueShowcaseJob(A(), NAME, "apply")).id)).toBe("done");
    const live = (await db().from("showcase_versions").select("seq, plan").eq("showcase_uuid", await uuid()).single()).data!;
    expect(live.seq).toBe(1);
  }, 240_000);

  it("then says unchanged for the live file, and rebuilt for a changed one, again without a write", async () => {
    const same = await dryRunShowcase(A(), NAME, null);
    expect(same).toMatchObject({ ok: true, live: 1, newVersion: false, workspaces: [{ slug: "w1", action: "unchanged" }] });
    const before = await rows();
    const changed = await dryRunShowcase(A(), NAME, { bytes: json(file("Two")), contentType: "application/json" });
    expect(changed).toMatchObject({ ok: true, live: 1, newVersion: true, workspaces: [{ slug: "w1", action: "rebuilt" }] });
    expect(changed.ok && changed.changes.length).toBeGreaterThan(0);
    expect(await rows()).toEqual(before);
  }, 120_000);

  it("reports the mistakes of a bad file and refuses a wrong digest, writing nothing", async () => {
    const before = await rows();
    const bad = await dryRunShowcase(A(), NAME, { bytes: json({ format: "ziffr.showcase/1" }), contentType: "application/json" });
    expect(bad.ok).toBe(false);
    await expect(dryRunShowcase(A(), NAME, { bytes: json(file("Two")), contentType: "application/json", claimedDigest: `sha256:${"0".repeat(64)}` })).rejects.toThrow(/digest/);
    expect(await rows()).toEqual(before);
  });

  it("lists what would stop an apply: a wrong expectLive, a foreign source for a linked Showcase", async () => {
    const stop = await dryRunShowcase(A(), NAME, null, { expectLive: 7 });
    expect(stop).toMatchObject({ ok: true, wouldApply: false });
    expect(stop.ok && stop.refusals.join(" ")).toContain("expected Version 7");
    await db().from("showcases").update({ source_repo: "orion/showcases" }).eq("id", await uuid());
    const foreign = await dryRunShowcase(A(), NAME, null, { source: { kind: "git", repository: "evil/repo", commit: "9f3c2ab", ref: "main" } });
    expect(foreign.ok && foreign.wouldApply).toBe(false);
    const own = await dryRunShowcase(A(), NAME, null, { source: { kind: "git", repository: "orion/showcases", commit: "9f3c2ab", ref: "main" } });
    expect(own.ok && own.wouldApply).toBe(true);
  });
});

describe("the cost of a dry run", () => {
  it("answers a file with too many Workspaces before compiling it, and refuses the dry run over the hour's budget", async () => {
    await db().from("showcase_partners").update({ max_workspaces_per_showcase: 1 }).eq("id", fx.A.id);
    const over = await dryRunShowcase(A(), NAME, { bytes: json(file("Over", ["w1", "w2"])), contentType: "application/json" });
    expect(over).toMatchObject({ ok: true, wouldApply: false, workspaces: [] });
    expect(over.ok && over.refusals[0]).toContain("may have 1 Workspaces");
    await db().from("showcase_partners").update({ max_workspaces_per_showcase: 50 }).eq("id", fx.A.id);
    const used = (await db().from("showcase_upload_log").select("*", { count: "exact", head: true }).eq("partner_id", fx.A.id).gt("at", new Date(Date.now() - 3_600_000).toISOString())).count ?? 0;
    await db().from("showcase_partners").update({ max_uploads_per_hour: used + 1 }).eq("id", fx.A.id);
    await dryRunShowcase(A(), NAME, { bytes: json(file("Two")), contentType: "application/json" });
    await expect(dryRunShowcase(A(), NAME, { bytes: json(file("Two")), contentType: "application/json" })).rejects.toThrow(/too many files/);
    await dryRunShowcase(A(), NAME, null);
    // Fail closed: with no uploads allowed at all the first dry run of a file is refused, never let through.
    await db().from("showcase_partners").update({ max_uploads_per_hour: 0 }).eq("id", fx.A.id);
    await expect(dryRunShowcase(A(), NAME, { bytes: json(file("Two")), contentType: "application/json" })).rejects.toThrow(/too many files/);
    await db().from("showcase_partners").update({ max_uploads_per_hour: 1000 }).eq("id", fx.A.id);
  });
});

describe("who may dry-run", () => {
  it("a read-only key may dry-run the stored file but not send a file", async () => {
    const reader = { ...A(), viaKey: { scopes: ["showcase:read"], onlyShowcase: null } } as never;
    expect((await dryRunShowcase(reader, NAME, null)).ok).toBe(true);
    await expect(dryRunShowcase(reader, NAME, { bytes: json(file("Two")), contentType: "application/json" })).rejects.toThrow();
  });
});

describe("expectLive", () => {
  it("a wrong number changes nothing, 409; the right one is applied and records the stated source", async () => {
    await db().from("showcases").update({ source_repo: null }).eq("id", await uuid());
    await uploadShowcase(A(), NAME, json(file("Three")), "application/json");
    const before = await rows();
    await expect(queueShowcaseJob(A(), NAME, "apply", { expectLive: 5 })).rejects.toThrow(ShowcaseConflict);
    // The database itself refuses, so a mismatch can never have queued a job.
    const { count } = await db().from("showcase_jobs").select("id", { count: "exact", head: true }).in("state", ["queued", "running"]);
    expect(count ?? 0).toBe(0);
    await expect(queueShowcaseJob(A(), NAME, "apply", { expectLive: null })).rejects.toThrow(/expected/);
    expect(await rows()).toEqual(before);
    const source = { kind: "git" as const, repository: "orion/showcases", commit: "9f3c2ab", ref: "main" };
    expect(await drain((await queueShowcaseJob(A(), NAME, "apply", { expectLive: 1, source, provenance: "stated" })).id)).toBe("done");
    const v = (await db().from("showcase_versions").select("seq, source, provenance").eq("showcase_uuid", await uuid()).eq("seq", 2).single()).data!;
    expect(v).toMatchObject({ provenance: "stated", source: { kind: "git", repository: "orion/showcases", commit: "9f3c2ab", ref: "main" } });
  }, 240_000);

  it("a linked Showcase refuses an apply and an upload from another repository", async () => {
    await db().from("showcases").update({ source_repo: "orion/showcases" }).eq("id", await uuid());
    const foreign = { kind: "git" as const, repository: "evil/repo", commit: "9f3c2ab", ref: "main" };
    await expect(queueShowcaseJob(A(), NAME, "apply", { source: foreign })).rejects.toThrow(ShowcaseRefused);
    await expect(uploadShowcase(A(), NAME, json(file("Four")), "application/json", null, foreign)).rejects.toThrow(ShowcaseRefused);
  });
});
