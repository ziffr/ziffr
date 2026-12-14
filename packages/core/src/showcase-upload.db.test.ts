// The Showcase service's upload, quotas and job queue against the local database (GLOSSARY: Showcase File, Showcase Partner;
// spec 0101 ticket 6 part A): a file is checked as `check` checks it and stored once, the same files again change nothing, a wrong
// digest and a file over a quota are refused in plain words before anything is stored, a second job of a Showcase is a 409, a cancel
// ends a waiting job, and another Partner's Showcase and job are the same "not there".
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packBundle } from "@ziffr/showcase";
import { db } from "./db";
import { showcasePartners } from "./test/showcase-fixtures";
import { cancelShowcaseJob, getShowcaseJob, latestShowcaseJob, queueShowcaseJob, ShowcaseConflict, ShowcaseSlowDown, uploadShowcase } from "./showcase-upload";
import { createShowcase, ShowcaseNotFound } from "./showcase-service";
import { ShowcaseRefused } from "./showcase-switch";

let fx: Awaited<ReturnType<typeof showcasePartners>>;
const file = (workspaces: number, name = "Tiny") => ({
  format: "ziffr.showcase/1", organisation: { name },
  workspaces: Array.from({ length: workspaces }, (_, i) => ({ slug: `w${i + 1}`, name: `Workspace ${i + 1}`, metrics: [{ id: "sales", name: "Sales" }] })),
});
const text = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const json = (v: unknown) => packBundle(new Map([["showcase.json", text(v)]]), "json");

beforeAll(async () => { fx = await showcasePartners(); });
afterAll(async () => { await fx.cleanup(); });

describe("upload", () => {
  it("stores a good file, answers `unchanged` for the same files, and replaces a changed one", async () => {
    const first = await uploadShowcase(fx.A.admin, "fund", json(file(2)), "application/json");
    expect(first).toMatchObject({ ok: true, status: "stored", workspaces: 2 });
    if (!first.ok) throw new Error(JSON.stringify(first.check));
    expect(first.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(await uploadShowcase(fx.A.admin, "fund", json(file(2)), "application/json", first.digest)).toMatchObject({ ok: true, status: "unchanged", digest: first.digest });
    // The same files packed as a zip are the same files.
    const zipped = packBundle(new Map([["showcase.json", text(file(2))]]), "zip");
    expect(await uploadShowcase(fx.A.admin, "fund", zipped, "application/zip")).toMatchObject({ ok: true, status: "unchanged" });
    expect(await uploadShowcase(fx.A.admin, "fund", json(file(3)), "application/json")).toMatchObject({ ok: true, status: "stored", workspaces: 3 });
    const { data } = await db().from("showcases").select("bundle_digest").eq("name", "fund").eq("partner_id", fx.A.id).single();
    expect(data?.bundle_digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("refuses a digest that does not match the files, and stores nothing", async () => {
    await expect(uploadShowcase(fx.A.admin, "fund", json(file(4)), "application/json", `sha256:${"0".repeat(64)}`)).rejects.toThrow(/does not match/);
    await expect(uploadShowcase(fx.A.admin, "fund", json(file(4)), "application/json", "nonsense")).rejects.toThrow(/sha256/);
    const { data } = await db().from("showcase_bundles").select("workspaces, showcases!inner(name, partner_id)").eq("showcases.partner_id", fx.A.id);
    expect(data?.map((r) => r.workspaces)).toEqual([3]);
  });

  it("does not store a file with mistakes, and answers with the check's own sentences", async () => {
    const bad = await uploadShowcase(fx.A.admin, "fund", json({ format: "ziffr.showcase/1" }), "application/json");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.check.mistakes.length).toBeGreaterThan(0);
    const hostile = await uploadShowcase(fx.A.admin, "fund", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0]), "application/zip");
    expect(hostile.ok).toBe(false);
  });

  it("refuses another Partner's Showcase and a missing one with the same answer", async () => {
    await expect(uploadShowcase(fx.A.admin, "secret-of-b", json(file(1)), "application/json")).rejects.toBeInstanceOf(ShowcaseNotFound);
    await expect(uploadShowcase(fx.A.admin, "nothing", json(file(1)), "application/json")).rejects.toBeInstanceOf(ShowcaseNotFound);
    await expect(uploadShowcase(fx.A.admin, "../x", json(file(1)), "application/json")).rejects.toBeInstanceOf(ShowcaseNotFound);
  });

  it("names the limit when a file is over a quota, before storing", async () => {
    await db().from("showcase_partners").update({ max_workspaces_per_showcase: 2 }).eq("id", fx.A.id);
    await expect(uploadShowcase(fx.A.admin, "fund", json(file(5)), "application/json")).rejects.toThrow(/may have 2 Workspaces; this file makes 5/);
    await db().from("showcase_partners").update({ max_workspaces_per_showcase: 50, max_workspaces: 1 }).eq("id", fx.A.id);
    await expect(uploadShowcase(fx.A.admin, "fund", json(file(2)), "application/json")).rejects.toThrow(/1 Workspaces in all/);
    await db().from("showcase_partners").update({ max_workspaces: 100, max_uploads_per_hour: 1 }).eq("id", fx.A.id);
    // One upload this hour was made already (the first of the tests): the next different file is slowed down.
    await expect(uploadShowcase(fx.A.admin, "fund", json(file(2, "Other")), "application/json")).rejects.toBeInstanceOf(ShowcaseSlowDown);
    // The same files are no upload at all.
    expect(await uploadShowcase(fx.A.admin, "fund", json(file(3)), "application/json")).toMatchObject({ status: "unchanged" });
    await db().from("showcase_partners").update({ max_uploads_per_hour: 20 }).eq("id", fx.A.id);
  });
});

describe("the Partner's Workspaces in all", () => {
  const A = () => ({ personId: fx.A.admin.personId, partnerId: fx.A.id });
  it("counts what each Showcase has claimed, so two Showcases whose files together exceed the limit are refused", async () => {
    await createShowcase(A(), "second");
    await db().from("showcase_partners").update({ max_workspaces: 5 }).eq("id", fx.A.id);
    expect(await uploadShowcase(fx.A.admin, "fund", json(file(3)), "application/json")).toMatchObject({ ok: true });
    await expect(uploadShowcase(fx.A.admin, "second", json(file(3)), "application/json")).rejects.toThrow(/5 Workspaces in all; its other Showcases have 3 and this file makes 3/);
    expect(await uploadShowcase(fx.A.admin, "second", json(file(2)), "application/json")).toMatchObject({ ok: true, status: "stored" });
  });

  it("lets only one of two uploads at once take the last place", async () => {
    await db().from("showcase_partners").update({ max_workspaces: 7 }).eq("id", fx.A.id);
    // fund 3 + second 2 stand; 2 are left and both want 2 of them.
    await createShowcase(A(), "third");
    await createShowcase(A(), "fourth");
    const both = await Promise.allSettled([uploadShowcase(fx.A.admin, "third", json(file(2, "T")), "application/json"), uploadShowcase(fx.A.admin, "fourth", json(file(2, "F")), "application/json")]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(both.filter((r) => r.status === "rejected")).toHaveLength(1);
  });

  it("refuses applies at once when the files claim more than the limit, and queues none", async () => {
    await db().from("showcase_partners").update({ max_workspaces: 6 }).eq("id", fx.A.id);
    const both = await Promise.allSettled([queueShowcaseJob(fx.A.admin, "fund", "apply"), queueShowcaseJob(fx.A.admin, "second", "apply")]);
    expect(both.every((r) => r.status === "rejected")).toBe(true);
    // The figure in the sentence is what the Partner's OTHER Showcases claim: fund 3, second 2 and one of third and fourth 2 stand (7): fund sees 4 others, second 5.
    const words = both.map((r) => (r.status === "rejected" ? String((r.reason as Error).message) : ""));
    expect(words.some((w) => /may have 6 Workspaces in all; its other Showcases have 4 and this one makes more/.test(w))).toBe(true);
    expect(words.some((w) => /its other Showcases have 5 and this one makes more/.test(w))).toBe(true);
    expect((await db().from("showcase_jobs").select("id").eq("partner_id", fx.A.id)).data ?? []).toHaveLength(0);
    await db().from("showcase_partners").update({ max_workspaces: 100 }).eq("id", fx.A.id);
  });

  it("stores the shape the check read, not a guess from the first bytes", async () => {
    await db().from("showcase_partners").update({ max_workspaces: 100 }).eq("id", fx.A.id);
    await uploadShowcase(fx.A.admin, "fund", packBundle(new Map([["showcase.json", text(file(1, "Z"))]]), "zip"), undefined);
    const { data } = await db().from("showcase_bundles").select("content_type, showcases!inner(name, partner_id)").eq("showcases.partner_id", fx.A.id).eq("showcases.name", "fund").single();
    expect(data?.content_type).toBe("application/zip");
  });
});

describe("jobs", () => {
  it("queues one job, refuses a second with a 409 and a new file meanwhile, and cancels the waiting one", async () => {
    const job = await queueShowcaseJob(fx.A.admin, "fund", "apply");
    expect(job).toMatchObject({ kind: "apply", state: "queued", showcase: "fund", progress: { done: 0 } });
    await expect(queueShowcaseJob(fx.A.admin, "fund", "verify")).rejects.toBeInstanceOf(ShowcaseConflict);
    await expect(uploadShowcase(fx.A.admin, "fund", json(file(2, "Newer")), "application/json")).rejects.toBeInstanceOf(ShowcaseConflict);
    expect((await latestShowcaseJob(fx.A.admin, "fund"))?.id).toBe(job.id);
    expect(JSON.stringify(await getShowcaseJob(fx.A.admin, job.id))).not.toContain("cursor");
    expect((await cancelShowcaseJob(fx.A.admin, job.id)).state).toBe("cancelled");
    expect(await queueShowcaseJob(fx.A.admin, "fund", "verify")).toMatchObject({ state: "queued" });
  });

  it("asks a running job to stop and leaves a finished one as it is", async () => {
    const { data: running } = await db().from("showcase_jobs").select("id").eq("state", "queued").eq("partner_id", fx.A.id).single();
    await db().from("showcase_jobs").update({ state: "running" }).eq("id", running!.id);
    expect(await cancelShowcaseJob(fx.A.admin, running!.id)).toMatchObject({ state: "running", cancelRequested: true });
    await db().from("showcase_jobs").update({ state: "done", finished_at: new Date().toISOString() }).eq("id", running!.id);
    expect((await cancelShowcaseJob(fx.A.admin, running!.id)).state).toBe("done");
  });

  it("refuses a build with no file, an unknown kind and another Partner's job", async () => {
    const ann = fx.A.admin;
    await db().from("showcase_bundles").delete().eq("showcase_uuid", (await db().from("showcases").select("id").eq("partner_id", fx.B.id).single()).data!.id);
    await expect(queueShowcaseJob(fx.B.admin, "secret-of-b", "apply")).rejects.toThrow(/no file yet/);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await expect(queueShowcaseJob(ann, "fund", "rm -rf" as any)).rejects.toThrow(/apply, verify, reset or delete/);
    const mine = (await latestShowcaseJob(ann, "fund"))!;
    await expect(getShowcaseJob(fx.B.admin, mine.id)).rejects.toBeInstanceOf(ShowcaseNotFound);
    await expect(getShowcaseJob(ann, "not-an-id")).rejects.toBeInstanceOf(ShowcaseNotFound);
    await expect(cancelShowcaseJob(fx.B.admin, mine.id)).rejects.toBeInstanceOf(ShowcaseNotFound);
  });

  it("limits the builds an hour of a Partner", async () => {
    await db().from("showcase_jobs").update({ state: "cancelled", finished_at: new Date().toISOString() }).eq("partner_id", fx.A.id).eq("state", "queued");
    await db().from("showcase_partners").update({ max_builds_per_hour: 1 }).eq("id", fx.A.id);
    await expect(queueShowcaseJob(fx.A.admin, "fund", "reset")).rejects.toBeInstanceOf(ShowcaseSlowDown);
    // A verify is no build.
    expect(await queueShowcaseJob(fx.A.admin, "fund", "verify")).toMatchObject({ state: "queued" });
  });

  it("is off when Showcases are off", async () => {
    await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "false" });
    await expect(queueShowcaseJob(fx.A.admin, "fund", "verify")).rejects.toBeInstanceOf(ShowcaseRefused);
    await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" });
  });

  it("clears finished jobs after 30 days and keeps the rest", async () => {
    const { data: old } = await db().from("showcase_jobs").insert({ showcase_uuid: (await db().from("showcases").select("id").eq("partner_id", fx.A.id).eq("name", "fund").single()).data!.id, partner_id: fx.A.id, kind: "verify", state: "done", finished_at: new Date(Date.now() - 31 * 864e5).toISOString() }).select("id").single();
    expect((await db().rpc("showcase_jobs_cleanup")).data).toBeGreaterThanOrEqual(1);
    expect((await db().from("showcase_jobs").select("id").eq("id", old!.id)).data).toEqual([]);
    expect((await db().from("showcase_jobs").select("id").eq("partner_id", fx.A.id)).data?.length).toBeGreaterThan(0);
  });
});
