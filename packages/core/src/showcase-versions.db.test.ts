// Showcase Versions against the local database (GLOSSARY: Showcase Version; spec 0102 ticket 4): a build job records a Version, the
// history is bounded (50 rows, 10 + 3 pinned copies, a quota), a file applied twice is kept once, Versions go with their Showcase,
// and another Partner's Showcase, a missing one and an Installation Admin who is no member all get "No such Showcase.".
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packBundle } from "@ziffr/showcase";
import { db } from "./db";
import { showcasePartners } from "./test/showcase-fixtures";
import { checkBundleBytes } from "./showcase-api";
import { showcaseJobTick } from "./showcase-job";
import { teardownShowcase } from "./showcase-runner";
import { showcaseRunnerActor } from "./showcase-runner-actor";
import { createShowcase, ShowcaseNotFound, showcaseIdForRunner } from "./showcase-service";
import { queueShowcaseJob, uploadShowcase } from "./showcase-upload";
import { getShowcaseVersion, getShowcaseVersionBundle, listShowcaseVersions, recordShowcaseVersion } from "./showcase-versions";
import { Refused } from "./actor";

let fx: Awaited<ReturnType<typeof showcasePartners>>;
const built: string[] = [];
const A = () => fx.A.admin;
const file = (name: string) => ({ format: "ziffr.showcase/1", organisation: { name }, meta: { label: `Label ${name}`, version: "1.0" }, workspaces: [{ slug: "w1", name: "Workspace 1", metrics: [{ id: "sales", name: `Sales ${name}` }] }] });
const json = (v: unknown) => packBundle(new Map([["showcase.json", new TextEncoder().encode(JSON.stringify(v))]]), "json");
const hex = (n: number) => n.toString(16).padStart(64, "0");
const uuidOf = async (name: string) => ((await db().from("showcases").select("id").eq("name", name).eq("partner_id", fx.A.id).single()).data!.id as string);
const versions = async (uuid: string) => (await db().from("showcase_versions").select("seq, state, digest, pinned").eq("showcase_uuid", uuid).order("seq")).data ?? [];
const copies = async (uuid: string) => (await db().from("showcase_version_bundles").select("digest").eq("showcase_uuid", uuid)).data ?? [];
/** Records a Version of a small file under a made-up digest (the digest only has to be 64 hex digits for the store). */
async function record(uuid: string, n: number, extra: Partial<Parameters<typeof recordShowcaseVersion>[1]> = {}) {
  const bytes = json(file(`F${n}`));
  const checked = checkBundleBytes(bytes, "application/json");
  return recordShowcaseVersion(await showcaseRunnerActor(), { showcaseUuid: uuid, digest: hex(n), runnerVersion: 6, file: checked.expanded!, type: "application/json", bytes, state: "live", by: fx.A.admin.personId, ...extra });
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
  for (const n of ["hist", "bounded", "gone", "built"]) await createShowcase(A(), n);
}, 60_000);
afterAll(async () => {
  const actor = await showcaseRunnerActor();
  for (const name of built) { const id = await showcaseIdForRunner(A(), name).catch(() => null); if (id) await teardownShowcase(actor, id).catch(() => undefined); }
  await fx.cleanup();
}, 120_000);

describe("recording and reading", () => {
  it("numbers Versions, keeps the newest live and lists newest first with the plan on one", async () => {
    const uuid = await uuidOf("hist");
    expect(await record(uuid, 1)).toBe(1);
    expect(await record(uuid, 2, { source: { kind: "git", repository: "orion/showcases", commit: "9f3c2ab", ref: "main", actor: "anna-k" }, provenance: "stated" })).toBe(2);
    expect(await record(uuid, 3, { state: "failed", result: { error: "It broke." } })).toBe(3);
    expect((await versions(uuid)).map((v) => [v.seq, v.state])).toEqual([[1, "superseded"], [2, "live"], [3, "failed"]]);
    const list = await listShowcaseVersions(A(), "hist");
    expect(list.map((v) => v.seq)).toEqual([3, 2, 1]);
    expect(list[1]).toMatchObject({ provenance: "stated", metaLabel: "Label F2", metaVersion: "1.0", bundleKept: true, source: { kind: "git", commit: "9f3c2ab" } });
    expect(JSON.stringify(list)).not.toContain("plan");
    const one = await getShowcaseVersion(A(), "hist", "2");
    expect(one.plan).toMatchObject({ organisation: "F2" });
  });

  it("a file applied twice is kept once", async () => {
    const uuid = await uuidOf("hist");
    await record(uuid, 2);
    expect((await copies(uuid)).filter((c) => c.digest === hex(2))).toHaveLength(1);
  });

  it("gives a stored copy back as it was uploaded, and says so when it is not kept", async () => {
    const got = await getShowcaseVersionBundle(A(), "hist", 1);
    expect(got.contentType).toBe("application/json");
    expect(Buffer.from(got.bytes).equals(Buffer.from(json(file("F1"))))).toBe(true);
    await db().from("showcase_version_bundles").delete().eq("showcase_uuid", await uuidOf("hist")).eq("digest", hex(1));
    await expect(getShowcaseVersionBundle(A(), "hist", 1)).rejects.toThrow(/no longer kept/);
    expect((await listShowcaseVersions(A(), "hist")).find((v) => v.seq === 1)?.bundleKept).toBe(false);
  });

  it("only the Recorder person may record", async () => {
    await expect(recordShowcaseVersion({ personId: fx.A.admin.personId }, { showcaseUuid: await uuidOf("hist"), digest: hex(9), runnerVersion: 6, file: checkBundleBytes(json(file("x")), "application/json").expanded!, type: "application/json", bytes: json(file("x")), state: "live" })).rejects.toBeInstanceOf(Refused);
  });
});

describe("another Partner, a missing Showcase and an Installation Admin who is no member", () => {
  it("get the same 'No such Showcase.' from every route", async () => {
    const B = fx.B.admin;
    const staff = { personId: fx.staff, partnerId: fx.A.id };
    const calls = (who: typeof B, name: string) => [() => listShowcaseVersions(who, name), () => getShowcaseVersion(who, name, 1), () => getShowcaseVersionBundle(who, name, 2)];
    for (const call of calls(B, "hist")) await expect(call()).rejects.toBeInstanceOf(ShowcaseNotFound);
    for (const call of calls(A(), "secret-of-b")) await expect(call()).rejects.toBeInstanceOf(ShowcaseNotFound);
    for (const call of calls(A(), "nothing")) await expect(call()).rejects.toBeInstanceOf(ShowcaseNotFound);
    for (const call of calls(A(), "../x")) await expect(call()).rejects.toBeInstanceOf(ShowcaseNotFound);
    for (const call of calls(staff, "hist")) await expect(call()).rejects.toBeInstanceOf(ShowcaseNotFound);
    for (const seq of ["0", "-1", "abc", "1.5", "99", "1e3", "", "99999999999"]) await expect(getShowcaseVersion(A(), "hist", seq)).rejects.toBeInstanceOf(ShowcaseNotFound);
  });
});

describe("the bounded history", () => {
  it("drops the 51st oldest row, keeps 10 copies and a pinned one, and never the live copy", async () => {
    const uuid = await uuidOf("bounded");
    for (let n = 1; n <= 2; n++) await record(uuid, n);
    // Pin Version 2 (the pin routes come with a later ticket; the trimming already honours the flag).
    await db().from("showcase_versions").update({ pinned: true }).eq("showcase_uuid", uuid).eq("seq", 2);
    for (let n = 3; n <= 52; n++) await record(uuid, n);
    const rows = await versions(uuid);
    expect(rows).toHaveLength(51);
    expect(rows.map((r) => r.seq).slice(0, 2)).toEqual([2, 3]);
    expect(rows.at(-1)).toMatchObject({ seq: 52, state: "live" });
    const kept = (await copies(uuid)).map((c) => c.digest).sort();
    expect(kept).toEqual([hex(2), ...Array.from({ length: 10 }, (_, i) => hex(43 + i))].sort());
  }, 120_000);

  it("keeps the live copy even when the quota is smaller than everything", async () => {
    const uuid = await uuidOf("bounded");
    const { error } = await db().rpc("showcase_versions_trim", { p_showcase: uuid, p_quota: 1 });
    expect(error).toBeNull();
    expect((await copies(uuid)).map((c) => c.digest).sort()).toEqual([hex(2), hex(52)].sort());
  });
});

describe("a Version goes with its Showcase", () => {
  it("is deleted with the Showcase", async () => {
    const uuid = await uuidOf("gone");
    await record(uuid, 1);
    expect(await versions(uuid)).toHaveLength(1);
    await db().from("showcases").delete().eq("id", uuid);
    expect(await versions(uuid)).toHaveLength(0);
    expect(await copies(uuid)).toHaveLength(0);
  });
});

describe("the build job", () => {
  it("records a Version for a new file, not for the same file built again, and not for a reset", async () => {
    built.push("built");
    await uploadShowcase(A(), "built", json(file("Built")), "application/json");
    const first = await queueShowcaseJob(A(), "built", "apply");
    expect(await drain(first.id)).toBe("done");
    const uuid = await uuidOf("built");
    expect(await versions(uuid)).toMatchObject([{ seq: 1, state: "live" }]);
    const row = (await db().from("showcase_versions").select("applied_by, source, provenance, plan, result").eq("showcase_uuid", uuid).single()).data!;
    expect(row).toMatchObject({ applied_by: fx.A.admin.personId, source: { kind: "cli" }, provenance: "verified" });
    expect(row.plan).toMatchObject({ organisation: "Built" });
    await db().from("showcases").update({ runner_version: 1 }).eq("id", uuid);
    expect(await drain((await queueShowcaseJob(A(), "built", "apply")).id)).toBe("done");
    expect(await drain((await queueShowcaseJob(A(), "built", "reset")).id)).toBe("done");
    expect(await versions(uuid)).toHaveLength(1);
    await uploadShowcase(A(), "built", json(file("Built again")), "application/json");
    const again = await queueShowcaseJob(A(), "built", "apply");
    const end = await drain(again.id);
    if (end !== "done") console.log("JOB", JSON.stringify((await db().from("showcase_jobs").select("*").eq("id", again.id).single()).data));
    expect(end).toBe("done");
    expect((await versions(uuid)).map((v) => [v.seq, v.state])).toEqual([[1, "superseded"], [2, "live"]]);
  }, 240_000);

  it("ends done and ready when the Version cannot be recorded", async () => {
    built.push("built");
    const uuid = await uuidOf("built");
    await uploadShowcase(A(), "built", json(file("Third")), "application/json");
    // A row already standing in the next number makes the recording refuse (a unique number per Showcase).
    const seq = ((await db().from("showcases").select("version_seq").eq("id", uuid).single()).data!.version_seq as number) + 1;
    const { data: row0 } = await db().from("showcase_versions").select("*").eq("showcase_uuid", uuid).limit(1).single();
    await db().from("showcase_versions").insert({ ...row0, id: undefined, seq, state: "superseded", digest: hex(777) });
    const job = await queueShowcaseJob(A(), "built", "apply");
    expect(await drain(job.id)).toBe("done");
    expect((await db().from("showcases").select("state").eq("id", uuid).single()).data!.state).toBe("ready");
    expect((await versions(uuid)).some((v) => v.state === "failed")).toBe(false);
  }, 240_000);
});
