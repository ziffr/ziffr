// Showcase expiry, extension and the nightly reset against the local database (GLOSSARY: Showcase, Showcase Partner; spec 0101
// ticket 7): an extension is capped and belongs to the Partner; a Showcase past its expiry is taken down with its stored file, words,
// sessions and jobs; the nightly reset queues one Showcase at a time, lets a visitor's Showcase wait twice, and leaves a Showcase
// whose stored file no longer passes untouched and marked. Nothing here sends mail: the service has no mail code to call.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packBundle } from "@ziffr/showcase";
import { db } from "./db";
import { showcasePartners } from "./test/showcase-fixtures";
import { queueShowcaseJob, uploadShowcase } from "./showcase-upload";
import { createShowcase, getShowcase, showcaseIdForRunner } from "./showcase-service";
import { deleteBackoffMs, extendShowcase, showcaseScheduleTick } from "./showcase-expiry";
import { showcaseJobTick } from "./showcase-job";
import { teardownShowcase } from "./showcase-runner";
import { showcaseRunnerActor } from "./showcase-runner-actor";

let fx: Awaited<ReturnType<typeof showcasePartners>>;
const mine: string[] = [];
const saved: Record<string, string | null> = {};
const NAMES = ["ZIFFR_SHOWCASE_RESET_HOUR", "ZIFFR_SHOWCASE_TIMEZONE"];
const file = (name: string) => ({ format: "ziffr.showcase/1", organisation: { name }, workspaces: [{ slug: "w1", name: "Workspace 1", metrics: [{ id: "sales", name: "Sales" }] }] });
const json = (v: unknown) => packBundle(new Map([["showcase.json", new TextEncoder().encode(JSON.stringify(v))]]), "json");
const A = () => fx.A.admin;
const row = async (name: string) => (await db().from("showcases").select("*").eq("name", name).eq("partner_id", fx.A.id).maybeSingle()).data;
const jobsOf = async (uuid: string) => (await db().from("showcase_jobs").select("id, kind, state, created_by").eq("showcase_uuid", uuid)).data ?? [];
const workspacesOf = async (name: string) => ((await db().from("workspaces").select("id").eq("showcase_id", await showcaseIdForRunner(A(), name))).data ?? []).length;

async function drainAll() {
  for (let i = 0; i < 80; i++) {
    const { count } = await db().from("showcase_jobs").select("id", { count: "exact", head: true }).in("state", ["queued", "running"]);
    if (!count) return;
    await showcaseJobTick();
  }
  throw new Error("jobs did not end");
}
/** A Showcase of Partner A, built from a one-Workspace file, ready. */
async function built(name: string) {
  await createShowcase(A(), name);
  mine.push(name);
  await uploadShowcase(A(), name, json(file(name)), "application/json");
  await queueShowcaseJob(A(), name, "apply");
  await drainAll();
  expect((await row(name))?.state).toBe("ready");
}
/** Keeps the nightly reset away from every other Showcase of the Partner, so a test sees only its own. */
async function onlyThis(name: string) {
  await db().from("showcases").update({ nightly_day: "2999-01-01" }).eq("partner_id", fx.A.id).neq("name", name);
  await db().from("showcases").update({ nightly_day: null, nightly_skips: 0, nightly_not_before: null }).eq("partner_id", fx.A.id).eq("name", name);
}
const person = async () => { const id = `t-${randomUUID()}`; await db().from("profiles").insert({ id, name: "Visitor", role: "", color: "#000" }); return id; };

beforeAll(async () => {
  fx = await showcasePartners();
  for (const n of NAMES) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASE_RESET_HOUR", value: String(new Date().getUTCHours()) });
  await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASE_TIMEZONE", value: "UTC" });
  await db().from("showcase_partners").update({ max_uploads_per_hour: 1000, max_builds_per_hour: 1000, max_workspaces: 100, max_showcases: 50 }).eq("id", fx.A.id);
}, 60_000);
afterAll(async () => {
  const actor = await showcaseRunnerActor();
  // Everything a test built, whichever Partner it belongs to: Workspaces and Organisations go through the teardown, the rest by id.
  const { data: all } = await db().from("showcases").select("id, showcase_id").in("partner_id", [fx.A.id, fx.B.id]);
  for (const s of all ?? []) {
    await db().from("showcase_jobs").delete().eq("showcase_uuid", s.id as string);
    await teardownShowcase(actor, s.showcase_id as string).catch(() => undefined);
    for (const t of ["showcase_access_words", "showcase_visit_sessions", "showcase_visit_links", "showcase_visit_log"]) await db().from(t).delete().eq("showcase_id", s.showcase_id as string);
  }
  for (const n of NAMES) { if (saved[n] === null) await db().from("installation_settings").delete().eq("name", n); else await db().from("installation_settings").upsert({ name: n, value: saved[n] }); }
  await fx.cleanup();
}, 120_000);

describe("extending a Showcase", () => {
  it("adds up to 60 days at a time, never past 180 days from the start, and only for its own Partner", async () => {
    const before = new Date((await getShowcase(A(), "fund")).expiresAt).getTime();
    const after = await extendShowcase(A(), "fund", 30);
    expect(new Date(after.expiresAt).getTime() - before).toBe(30 * 86_400_000);
    await expect(extendShowcase(A(), "fund", 61)).rejects.toThrow(/1 to 60 days/);
    await expect(extendShowcase(A(), "fund", 0)).rejects.toThrow();
    await expect(extendShowcase(A(), "fund", 1.5)).rejects.toThrow();
    const capped = await extendShowcase(A(), "fund", 60);
    const created = new Date((await row("fund"))!.created_at as string).getTime();
    expect(new Date(capped.expiresAt).getTime()).toBeLessThanOrEqual(created + 180 * 86_400_000);
    await extendShowcase(A(), "fund", 60).catch(() => undefined);
    await expect(extendShowcase(A(), "fund", 1)).rejects.toThrow(/longest/);
    await expect(extendShowcase(fx.B.admin, "fund", 5)).rejects.toThrow("No such Showcase.");
    await expect(extendShowcase(A(), "no-such", 5)).rejects.toThrow("No such Showcase.");
  });
  it("carries a warning in the last seven days and none before", async () => {
    await createShowcase(A(), "soon");
    await db().from("showcases").update({ expires_at: new Date(Date.now() + 3 * 86_400_000).toISOString() }).eq("name", "soon").eq("partner_id", fx.A.id);
    expect((await getShowcase(A(), "soon")).warning).toMatch(/ends in 3 days/);
    expect((await getShowcase(A(), "fund")).warning).toBeNull();
    await db().from("showcases").delete().eq("name", "soon").eq("partner_id", fx.A.id);
  });
  it("refuses a Showcase that has ended and a suspended Partner", async () => {
    await createShowcase(A(), "ended");
    await db().from("showcases").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("name", "ended").eq("partner_id", fx.A.id);
    await expect(extendShowcase(A(), "ended", 5)).rejects.toThrow(/has ended/);
    await db().from("showcases").delete().eq("name", "ended").eq("partner_id", fx.A.id);
    await db().from("showcase_partners").update({ status: "suspended" }).eq("id", fx.A.id);
    await expect(extendShowcase(A(), "fund", 5)).rejects.toThrow(/suspended/);
    await db().from("showcase_partners").update({ status: "active" }).eq("id", fx.A.id);
  });
});

describe("a Showcase past its expiry", () => {
  it("waits longer after each failed delete, up to a day", () => {
    expect([0, 1, 2, 3].map(deleteBackoffMs)).toEqual([600_000, 1_200_000, 2_400_000, 4_800_000]);
    expect(deleteBackoffMs(40)).toBe(86_400_000);
  });
  it("does not queue a second delete while one is going, and backs off after a failed one", async () => {
    await createShowcase(A(), "stuck");
    const u = (await row("stuck"))!;
    await db().from("showcases").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", u.id);
    const j = await db().from("showcase_jobs").insert({ showcase_uuid: u.id, partner_id: fx.A.id, kind: "delete", state: "failed", finished_at: new Date().toISOString(), created_by: null }).select("id").single();
    expect(j.error).toBeNull();
    await showcaseScheduleTick();
    expect((await jobsOf(u.id as string)).filter((x) => x.kind === "delete")).toHaveLength(1);
    await db().from("showcase_jobs").update({ created_at: new Date(Date.now() - 3_600_000).toISOString() }).eq("showcase_uuid", u.id);
    await showcaseScheduleTick();
    expect((await jobsOf(u.id as string)).filter((x) => x.kind === "delete").length).toBeGreaterThanOrEqual(2);
    await db().from("showcase_jobs").delete().eq("showcase_uuid", u.id);
    await db().from("showcases").delete().eq("id", u.id);
  }, 60_000);

  it("is taken down with its Workspaces, stored file, Access Words, sessions and jobs, and nothing else of the Partner is touched", async () => {
    await built("gone");
    await built("stays");
    const g = (await row("gone"))!;
    const who = await person();
    const gid = g.showcase_id as string;
    await db().from("showcase_access_words").insert({ showcase_id: gid, label: "Anna", word_hash: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), person_id: who, made_by: "x", expires_at: new Date(Date.now() + 86_400_000).toISOString() });
    await db().from("showcase_visit_sessions").insert({ secret_hash: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), showcase_id: gid, person_id: who, made_by: "x", expires_at: new Date(Date.now() + 3_600_000).toISOString() });
    // The Versions and their stored files go with the Showcase: a Partner's uploaded file must not outlive it (spec 0102 decision 16).
    expect(((await db().from("showcase_versions").select("seq").eq("showcase_uuid", g.id as string)).data ?? []).length, "a Version was recorded").toBeGreaterThan(0);
    expect(((await db().from("showcase_version_bundles").select("digest").eq("showcase_uuid", g.id as string)).data ?? []).length, "its file was kept").toBeGreaterThan(0);
    await db().from("showcase_visit_log").insert({ showcase_id: gid, label: "Anna", started_as: "Test Person" });
    await db().from("showcases").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", g.id);
    const result = await showcaseScheduleTick();
    expect(result.expired).toBeGreaterThanOrEqual(1);
    await drainAll();
    expect(await row("gone")).toBeNull();
    for (const [table, column] of [["showcase_bundles", "showcase_uuid"], ["showcase_jobs", "showcase_uuid"], ["showcase_versions", "showcase_uuid"], ["showcase_version_bundles", "showcase_uuid"], ["showcase_kpi_records", "showcase_uuid"]] as const) expect((await db().from(table).select(column).eq(column, g.id as string)).data).toEqual([]);
    for (const table of ["showcase_access_words", "showcase_visit_sessions", "showcase_visit_links", "showcase_visit_log", "workspaces", "organisations"]) expect((await db().from(table).select("showcase_id").eq("showcase_id", gid)).data, table).toEqual([]);
    expect(await row("stays")).not.toBeNull();
    expect(await workspacesOf("stays")).toBe(1);
    await db().from("profiles").delete().eq("id", who);
  }, 180_000);

  it("every table that holds a Showcase's or a Partner's rows is known to the expiry (a new one must be decided here)", async () => {
    const { data } = await db().rpc("showcase_tables_with_owner_columns");
    const known = new Set(["showcases", "showcase_partners", "showcase_partner_people", "showcase_keys", "showcase_key_failures", "showcase_partner_links", "showcase_partner_sessions", "showcase_bundles", "showcase_versions", "showcase_version_bundles", "showcase_jobs", "showcase_upload_log", "showcase_access_words", "showcase_visit_sessions", "showcase_visit_links", "showcase_visit_log", "showcase_trusts", "showcase_oidc_tokens", "showcase_kpi_records", "workspaces", "organisations"]);
    const found = ((data ?? []) as { table_name: string }[]).map((r) => r.table_name);
    expect(found.filter((t) => !known.has(t))).toEqual([]);
  });
});

describe("the nightly reset", () => {
  it("does not build a file that was stored but never applied while the Showcase is held", async () => {
    await built("heldnight");
    await onlyThis("heldnight");
    const id = (await row("heldnight"))!.id as string;
    await db().from("showcases").update({ held: true }).eq("id", id);
    // A file stored behind the live Version's back (the bypass a failed unhold used to leave): its digest is not the live one.
    await db().from("showcase_bundles").update({ digest: "f".repeat(64) }).eq("showcase_uuid", id);
    expect((await showcaseScheduleTick()).reset).toBe(0);
    expect((await jobsOf(id)).filter((j) => j.kind === "reset")).toHaveLength(0);
    await expect(queueShowcaseJob(A(), "heldnight", "reset")).rejects.toThrow(/held/);
  }, 120_000);
  it("queues one reset of a ready Showcase, once a day, and keeps its report", async () => {
    await built("night");
    await onlyThis("night");
    const first = await showcaseScheduleTick();
    expect(first.reset).toBe(1);
    const jobs = await jobsOf((await row("night"))!.id as string);
    expect(jobs.filter((j) => j.kind === "reset" && j.created_by === null)).toHaveLength(1);
    // One at a time: while it waits, nothing else is queued.
    expect((await showcaseScheduleTick()).reset).toBe(0);
    await drainAll();
    const r = (await row("night"))!;
    expect(r.state).toBe("ready");
    expect(r.last_reset_at).not.toBeNull();
    expect(r.reset_report).toMatchObject({ workspaces: { built: 1 } });
    expect(typeof (r.reset_report as { seconds: number }).seconds).toBe("number");
    expect((await getShowcase(A(), "night")).lastReset?.seconds).toBeGreaterThanOrEqual(0);
    // The day is used up.
    expect((await showcaseScheduleTick()).reset).toBe(0);
    expect(await workspacesOf("night")).toBe(1);
  }, 180_000);

  it("lets a Showcase with a visitor wait twice, then resets it anyway", async () => {
    await built("busy");
    await onlyThis("busy");
    const b = (await row("busy"))!;
    const who = await person();
    await db().from("showcase_visit_sessions").insert({ secret_hash: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), showcase_id: b.showcase_id, person_id: who, made_by: "x", expires_at: new Date(Date.now() + 3_600_000).toISOString() });
    const one = await showcaseScheduleTick();
    expect(one).toMatchObject({ skipped: 1, reset: 0 });
    expect((await row("busy"))!.nightly_skips).toBe(1);
    // Looked at again only after the ten minutes.
    expect(await showcaseScheduleTick()).toMatchObject({ skipped: 0, reset: 0 });
    await db().from("showcases").update({ nightly_not_before: null }).eq("id", b.id);
    expect(await showcaseScheduleTick()).toMatchObject({ skipped: 1, reset: 0 });
    await db().from("showcases").update({ nightly_not_before: null }).eq("id", b.id);
    expect(await showcaseScheduleTick()).toMatchObject({ skipped: 0, reset: 1 });
    await drainAll();
    expect((await row("busy"))!.nightly_skips).toBe(0);
    await db().from("profiles").delete().eq("id", who);
  }, 180_000);

  it("leaves a Showcase whose stored file no longer passes as it is, marked needs attention, and a manual reset does not empty it either", async () => {
    await built("old");
    await onlyThis("old");
    const o = (await row("old"))!;
    const bad = Buffer.from(JSON.stringify({ format: "ziffr.showcase/99" })).toString("hex");
    await db().from("showcase_bundles").update({ bytes: `\\x${bad}`, content_type: "application/json" }).eq("showcase_uuid", o.id);
    const result = await showcaseScheduleTick();
    expect(result.attention).toBe(1);
    expect(await jobsOf(o.id as string)).toHaveLength(1);
    const after = (await getShowcase(A(), "old"));
    expect(after.state).toBe("needs_attention");
    expect(after.attention).toMatch(/does not pass the check/);
    expect(await workspacesOf("old")).toBe(1);
    // A reset asked for by a person is refused before it takes anything down, and says why.
    await db().from("showcases").update({ state: "ready" }).eq("id", o.id);
    const job = await queueShowcaseJob(A(), "old", "reset");
    await drainAll();
    const ended = (await db().from("showcase_jobs").select("state, error").eq("id", job.id).single()).data!;
    expect(ended.state).toBe("failed");
    expect(ended.error).toMatch(/does not pass the check/);
    expect(await workspacesOf("old")).toBe(1);
    expect((await getShowcase(A(), "old")).state).toBe("needs_attention");
  }, 180_000);

  it("goes on to the next Partner when the first one's due Showcase has a job going, and waits while a person's reset runs", async () => {
    await built("starve-a");
    await createShowcase(fx.B.admin, "starve-b");
    await uploadShowcase(fx.B.admin, "starve-b", json(file("starve-b")), "application/json");
    await queueShowcaseJob(fx.B.admin, "starve-b", "apply");
    await drainAll();
    const bRow = (await db().from("showcases").select("*").eq("name", "starve-b").eq("partner_id", fx.B.id).single()).data!;
    expect(bRow.state).toBe("ready");
    for (const id of [fx.A.id, fx.B.id]) await db().from("showcases").update({ nightly_day: "2999-01-01" }).eq("partner_id", id);
    await db().from("showcases").update({ nightly_day: null, nightly_skips: 0, nightly_not_before: null }).in("name", ["starve-a", "starve-b"]);
    const a = (await row("starve-a"))!;
    // A's Showcase has a job going (a check), so the nightly reset cannot queue it; B's must still get its turn.
    await db().from("showcase_jobs").insert({ showcase_uuid: a.id, partner_id: fx.A.id, kind: "verify", created_by: null });
    expect(await showcaseScheduleTick()).toMatchObject({ reset: 1 });
    expect((await jobsOf(bRow.id as string)).filter((j) => j.kind === "reset")).toHaveLength(1);
    expect((await jobsOf(a.id as string)).filter((j) => j.kind === "reset")).toHaveLength(0);
    // A reset a person asked for counts like any: while it is queued, no nightly reset is queued.
    await db().from("showcases").update({ nightly_day: null }).eq("id", a.id);
    await db().from("showcase_jobs").update({ state: "cancelled", finished_at: new Date().toISOString() }).eq("showcase_uuid", a.id);
    expect((await showcaseScheduleTick()).reset).toBe(0);
    await drainAll();
    expect((await showcaseScheduleTick()).reset).toBe(1);
    await drainAll();
  }, 240_000);

  it("does nothing outside the window and for a suspended Partner", async () => {
    await built("late");
    await onlyThis("late");
    const hourNow = new Date().getUTCHours();
    await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASE_RESET_HOUR", value: String((hourNow + 12) % 24) });
    expect((await showcaseScheduleTick()).reset).toBe(0);
    await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASE_RESET_HOUR", value: String(hourNow) });
    await db().from("showcase_partners").update({ status: "suspended" }).eq("id", fx.A.id);
    expect((await showcaseScheduleTick()).reset).toBe(0);
    await db().from("showcase_partners").update({ status: "active" }).eq("id", fx.A.id);
    expect((await showcaseScheduleTick()).reset).toBe(1);
    await drainAll();
  }, 180_000);
});
