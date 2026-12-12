// Rollback, pin and hold against the local database (GLOSSARY: Showcase Version; spec 0102 ticket 6): a rollback applies a stored file as
// a new Version, a pin keeps a file and holds the Showcase (three at most), a pushed file waits as a held Version until an unhold applies
// it, and another Partner gets "No such Showcase.".
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packBundle } from "@ziffr/showcase";
import { db } from "./db";
import { showcasePartners } from "./test/showcase-fixtures";
import { holdShowcase, pinShowcaseVersion, rollbackShowcase, unholdShowcase, unpinShowcaseVersion } from "./showcase-hold";
import { showcaseJobTick } from "./showcase-job";
import { teardownShowcase } from "./showcase-runner";
import { showcaseRunnerActor } from "./showcase-runner-actor";
import { createShowcase, ShowcaseNotFound, showcaseIdForRunner } from "./showcase-service";
import { queueShowcaseJob, ShowcaseConflict, uploadShowcase } from "./showcase-upload";
import { Refused } from "./actor";
import { addShowcaseTrust } from "./showcase-trusts";

let fx: Awaited<ReturnType<typeof showcasePartners>>;
const A = () => fx.A.admin;
const NAME = "holddemo";
const file = (label: string) => ({ format: "ziffr.showcase/1", organisation: { name: "Hold" }, meta: { label, version: "1.0" }, workspaces: [{ slug: "w1", name: "Workspace 1", metrics: [{ id: "sales", name: `Sales ${label}` }] }] });
const json = (v: unknown) => packBundle(new Map([["showcase.json", new TextEncoder().encode(JSON.stringify(v))]]), "json");
const uuid = async () => ((await db().from("showcases").select("id").eq("name", NAME).eq("partner_id", fx.A.id).single()).data!.id as string);
const versions = async () => (await db().from("showcase_versions").select("seq, state, source, restored_from, pinned, digest").eq("showcase_uuid", await uuid()).order("seq")).data ?? [];
async function drain(id: string) {
  for (let i = 0; i < 60; i++) {
    const row = await db().from("showcase_jobs").select("state").eq("id", id).maybeSingle();
    if (!row.data || !["queued", "running"].includes(row.data.state as string)) return row.data?.state ?? "gone";
    await showcaseJobTick();
  }
  throw new Error("the job did not end");
}
/** Pushes a file and applies it, so one more Version is live. */
async function applyFile(label: string) {
  await uploadShowcase(A(), NAME, json(file(label)), "application/json");
  expect(await drain((await queueShowcaseJob(A(), NAME, "apply")).id)).toBe("done");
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

describe("rollback, pin and hold", () => {
  it("rolls back to an older Version as a new one, and refuses the live one", async () => {
    await applyFile("One");
    await applyFile("Two");
    await applyFile("Three");
    await expect(rollbackShowcase(A(), NAME, 3)).rejects.toBeInstanceOf(Refused);
    await expect(rollbackShowcase(A(), NAME, 1, 1)).rejects.toBeInstanceOf(ShowcaseConflict);
    expect(await drain((await rollbackShowcase(A(), NAME, 1, 3)).id)).toBe("done");
    const all = await versions();
    expect(all.map((v) => v.seq)).toEqual([1, 2, 3, 4]);
    expect(all[3]).toMatchObject({ state: "live", restored_from: 1 });
    expect((all[3]!.source as { kind: string }).kind).toBe("rollback");
    expect(all[0]!.state).toBe("superseded");
  }, 400_000);

  it("pins at most three, holds, keeps a pushed file as held, and applies it on unpin", async () => {
    await expect(pinShowcaseVersion(A(), NAME, 99)).rejects.toThrow(/no such Version/);
    await pinShowcaseVersion(A(), NAME, 1);
    await pinShowcaseVersion(A(), NAME, 2);
    const three = await pinShowcaseVersion(A(), NAME, 3);
    expect(three).toMatchObject({ held: true, pinned: [1, 2, 3] });
    await expect(pinShowcaseVersion(A(), NAME, 4)).rejects.toThrow(/3 pinned/);
    const up = await uploadShowcase(A(), NAME, json(file("Five")), "application/json");
    expect(up).toMatchObject({ ok: true, status: "held", version: 5 });
    await expect(queueShowcaseJob(A(), NAME, "apply")).rejects.toBeInstanceOf(ShowcaseConflict);
    expect((await versions()).find((v) => v.seq === 5)).toMatchObject({ state: "held" });
    // a newer pushed file replaces the held one
    expect(await uploadShowcase(A(), NAME, json(file("Six")), "application/json")).toMatchObject({ status: "held", version: 6 });
    expect((await versions()).filter((v) => v.state === "held").map((v) => v.seq)).toEqual([6]);
    await unpinShowcaseVersion(A(), NAME, 1);
    const last = await unpinShowcaseVersion(A(), NAME);
    expect(last.pinned).toEqual([]);
    expect(last.held).toBe(false);
    expect(last.job).not.toBeNull();
    expect(await drain(last.job!.id)).toBe("done");
    expect((await versions()).filter((v) => v.state === "live").map((v) => v.seq)).toEqual([7]);
  }, 600_000);

  it("holds without a pin, and an unhold with nothing waiting applies nothing", async () => {
    expect(await holdShowcase(A(), NAME)).toMatchObject({ held: true, pinned: [] });
    const done = await unholdShowcase(A(), NAME);
    expect(done).toMatchObject({ held: false, job: null });
  }, 60_000);

  it("refuses a rollback whose file is gone, changing nothing", async () => {
    const id = await uuid();
    const before = await versions();
    await db().from("showcase_version_bundles").delete().eq("showcase_uuid", id).eq("digest", (await db().from("showcase_versions").select("digest").eq("showcase_uuid", id).eq("seq", 2).single()).data!.digest as string);
    await expect(rollbackShowcase(A(), NAME, 2)).rejects.toThrow(/no longer kept/);
    expect(await versions()).toEqual(before);
  }, 60_000);

  it("leaves the stored file as it was when a rollback is refused after the file was put", async () => {
    const id = await uuid();
    const stored = async () => (await db().from("showcase_bundles").select("digest").eq("showcase_uuid", id).single()).data!.digest as string;
    const before = await stored();
    const live = (await db().from("showcase_versions").select("seq").eq("showcase_uuid", id).eq("state", "live").single()).data!.seq as number;
    const older = (await versions()).find((v) => v.seq !== live && v.state === "superseded" && v.seq !== 2)!.seq as number;
    // The builds an hour run out: the put goes through, the queue refuses, the old file must be back.
    await db().from("showcase_partners").update({ max_builds_per_hour: 0 }).eq("id", fx.A.id);
    await expect(rollbackShowcase(A(), NAME, older)).rejects.toThrow();
    await db().from("showcase_partners").update({ max_builds_per_hour: 1000 }).eq("id", fx.A.id);
    expect(await stored()).toBe(before);
    // A job still running: the file is not replaced either.
    const running = await queueShowcaseJob(A(), NAME, "verify");
    await expect(rollbackShowcase(A(), NAME, older)).rejects.toThrow();
    expect(await stored()).toBe(before);
    await drain(running.id);
  }, 240_000);

  it("lets only one of two rollbacks at once store its file and queue its job", async () => {
    const id = await uuid();
    const live = (await db().from("showcase_versions").select("seq").eq("showcase_uuid", id).eq("state", "live").single()).data!.seq as number;
    const olds = (await versions()).filter((v) => v.seq !== live && v.state === "superseded" && v.seq !== 2).slice(0, 2);
    expect(olds.length).toBe(2);
    const both = await Promise.allSettled(olds.map((v) => rollbackShowcase(A(), NAME, v.seq as number)));
    const won = both.flatMap((r, i) => (r.status === "fulfilled" ? [{ i, job: r.value }] : []));
    expect(won).toHaveLength(1);
    const lost = both.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(ShowcaseConflict);
    // The stored file is the winner's, never the loser's.
    const stored = (await db().from("showcase_bundles").select("digest").eq("showcase_uuid", id).single()).data!.digest as string;
    expect(stored).toBe(olds[won[0]!.i]!.digest);
    expect(await drain(won[0]!.job.id)).toBe("done");
  }, 400_000);

  it("refuses a CI key (ephemeral) to unhold or unpin, but not a person's key", async () => {
    await holdShowcase(A(), NAME);
    const trust = await addShowcaseTrust(A(), NAME, { repository: "acme/site", repositoryId: 1001, ownerId: 2002, refs: ["refs/heads/main"], workflow: ".github/workflows/showcase.yml@refs/heads/main" });
    const sc = (await db().from("showcase_trusts").select("id, showcase_id").eq("partner_id", fx.A.id).limit(1).single()).data!;
    const now = Date.now();
    const key = async (kind: "ephemeral" | "standard", tag: string) => (await db().from("showcase_keys").insert({
      partner_id: fx.A.id, person_id: A().personId, name: tag, prefix: tag, secret_hash: "a".repeat(64), kind,
      ...(kind === "ephemeral" ? { trust_id: sc.id, showcase_id: sc.showcase_id, scopes: ["showcase:build"], created_at: new Date(now).toISOString(), expires_at: new Date(now + 600_000).toISOString() } : { scopes: ["showcase:build"], expires_at: new Date(now + 600_000).toISOString() }),
    }).select("id").single()).data!.id as string;
    void trust;
    const asKey = async (keyId: string) => ({ ...A(), viaKey: { scopes: ["showcase:build"], onlyShowcase: null, keyId } });
    const ci = await asKey(await key("ephemeral", "c1c1c1c1c1c1"));
    await expect(unholdShowcase(ci, NAME)).rejects.toThrow(/pipeline/);
    await expect(unpinShowcaseVersion(ci, NAME)).rejects.toThrow(/pipeline/);
    expect((await db().from("showcases").select("held").eq("id", await uuid()).single()).data!.held).toBe(true);
    const person = await asKey(await key("standard", "d2d2d2d2d2d2"));
    expect(await unholdShowcase(person, NAME)).toMatchObject({ held: false });
  }, 60_000);

  it("ends the hold with the queued apply in one step: a refused queue leaves it held, a queued one ends it", async () => {
    await holdShowcase(A(), NAME);
    expect(await uploadShowcase(A(), NAME, json(file("Waiting")), "application/json")).toMatchObject({ ok: true, status: "held" });
    const id = await uuid();
    const stored = async () => (await db().from("showcase_bundles").select("digest").eq("showcase_uuid", id).single()).data!.digest as string;
    const before = await stored();
    await db().from("showcase_partners").update({ max_builds_per_hour: 0 }).eq("id", fx.A.id);
    await expect(unholdShowcase(A(), NAME)).rejects.toThrow();
    expect((await db().from("showcases").select("held").eq("id", id).single()).data!.held).toBe(true);
    expect(await stored()).toBe(before);
    await db().from("showcase_partners").update({ max_builds_per_hour: 1000 }).eq("id", fx.A.id);
    const done = await unholdShowcase(A(), NAME);
    expect(done.held).toBe(false);
    expect(done.job).not.toBeNull();
    expect((await db().from("showcases").select("held").eq("id", id).single()).data!.held).toBe(false);
    await drain(done.job!.id);
  }, 240_000);

  it("shows another Partner no such Showcase", async () => {
    const B = fx.B.admin;
    for (const call of [() => rollbackShowcase(B, NAME, 1), () => pinShowcaseVersion(B, NAME, 1), () => unpinShowcaseVersion(B, NAME), () => holdShowcase(B, NAME), () => unholdShowcase(B, NAME)]) {
      await expect(call()).rejects.toBeInstanceOf(ShowcaseNotFound);
    }
  }, 60_000);
});
