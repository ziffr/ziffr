// Release Lists and the Release against the real database (spec 0081, ticket #1709): each operation, Owner only, a value that
// changes reaching nobody before a Release, Releases that cannot be edited, and what stops and what never stops when
// Feature Access has lapsed.
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { FeatureUnavailable, setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { mailboxKey } from "@ziffr/core/mail";
import { sealRow } from "@ziffr/core/sealed-columns";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { exactHashOf } from "./recipient-rules";
import { addMetricToReleaseList, ConfirmationNeeded, createReleaseList, getReleaseList, listReleaseLists, previewAddMetricToReleaseList, publishRelease, withdrawRelease } from "./release-lists";

// A key made at run time: nothing here looks like a secret, and the value is never read as one.
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(() => { delete process.env.ZIFFR_CLOUD_KEY; size = `Size ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});

async function setup() {
  const w = await workspace("Release lists");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const metric = await w.metric(owner, { name: "Surcharge" });
  const other = await w.metric(owner, { name: "Factor" });
  await w.value(metric.id, "2026-01-01", 12);
  await w.value(other.id, "2026-01-01", 3);
  return { w, owner, actor: w.actor(owner), metric, other };
}
/** Turns Ziffr Cloud on with the Release Lists feature on, or (on = false) leaves the account without it. */
async function cloud(owner: string, on: boolean) {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values: { release_lists: on, release_list_recipients: 10 } });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
}
/** A Recipient as the later tickets will write one: the address sealed for the row, and its mailbox beside it. */
async function recipient(workspaceId: string, listId: string, email: string, status: string) {
  const row = await sealRow("release_list_recipients", workspaceId, { id: crypto.randomUUID(), workspace_id: workspaceId, list_id: listId, email, address_hash: createHash("sha256").update(mailboxKey(email), "utf8").digest("hex"), exact_hash: exactHashOf(email), status, ...(status === "revoked" ? { revoked_at: new Date().toISOString() } : {}) });
  await db().from("release_list_recipients").insert(row).throwOnError();
}
/** Seals what is written from here on, as an Installation with a secrets key does (a key made at run time). */
function sealing() {
  const saved = process.env.ZIFFR_SECRETS_KEY;
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 61).toString("base64");
  cleanups.push(async () => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
}

describe("creating a list", () => {
  it("makes an empty list, or one from a Metric", async () => {
    const { actor, metric } = await setup();
    const empty = await createReleaseList(actor, { name: "  Prices  " });
    const from = await createReleaseList(actor, { name: "From a Metric", metricId: metric.id });
    expect((await getReleaseList(actor, empty.id)).items).toEqual([]);
    expect((await getReleaseList(actor, empty.id)).name).toBe("Prices");
    expect((await getReleaseList(actor, from.id)).items).toMatchObject([{ metricId: metric.id, name: "Surcharge", position: 1 }]);
    expect((await listReleaseLists(actor)).map((l) => [l.name, l.metrics]).sort()).toEqual([["From a Metric", 1], ["Prices", 0]]);
  });

  it("refuses a blank name, markup, and a Metric the Owner does not see, leaving no list behind", async () => {
    const { w, actor } = await setup();
    await expect(createReleaseList(actor, { name: "   " })).rejects.toBeInstanceOf(Refused);
    await expect(createReleaseList(actor, { name: "<b>x</b>" })).rejects.toBeInstanceOf(Refused);
    await expect(createReleaseList(actor, { name: "x", metricId: 999_999_999 })).rejects.toBeInstanceOf(Forbidden);
    const elsewhere = await workspace("Elsewhere");
    cleanups.push(elsewhere.cleanup);
    const foreign = await elsewhere.metric(await elsewhere.person("owner"));
    await expect(createReleaseList(actor, { name: "x", metricId: foreign.id })).rejects.toBeInstanceOf(Forbidden);
    expect(await listReleaseLists(actor)).toEqual([]);
    void w;
  });
});

describe("adding a Metric", () => {
  it("adds in a fixed order, and one Metric may be in several lists", async () => {
    const { actor, metric, other } = await setup();
    const a = await createReleaseList(actor, { name: "A" });
    const b = await createReleaseList(actor, { name: "B" });
    await addMetricToReleaseList(actor, a.id, other.id);
    await addMetricToReleaseList(actor, a.id, metric.id);
    await addMetricToReleaseList(actor, b.id, metric.id);
    expect((await getReleaseList(actor, a.id)).items.map((i) => [i.metricId, i.position])).toEqual([[other.id, 1], [metric.id, 2]]);
    expect((await getReleaseList(actor, b.id)).items.map((i) => i.metricId)).toEqual([metric.id]);
    await expect(addMetricToReleaseList(actor, a.id, metric.id)).rejects.toBeInstanceOf(Refused);
  });

  it("names the Recipients who would gain access and asks first; revoked and erased ones are not named", async () => {
    const { w, actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "Told" });
    await recipient(w.id, list.id, "b@acme.test", "pending");
    await recipient(w.id, list.id, "a@acme.test", "active");
    await recipient(w.id, list.id, "gone@acme.test", "revoked");
    await recipient(w.id, list.id, "erased@acme.test", "erased");
    expect(await previewAddMetricToReleaseList(actor, list.id, metric.id)).toEqual({ alreadyInList: false, recipients: ["a@acme.test", "b@acme.test"] });
    const refused = await addMetricToReleaseList(actor, list.id, metric.id).catch((e) => e);
    expect(refused).toBeInstanceOf(ConfirmationNeeded);
    expect((refused as ConfirmationNeeded).recipients).toEqual(["a@acme.test", "b@acme.test"]);
    expect((await getReleaseList(actor, list.id)).items).toEqual([]);
    await addMetricToReleaseList(actor, list.id, metric.id, true);
    expect((await getReleaseList(actor, list.id)).items).toHaveLength(1);
    expect(await previewAddMetricToReleaseList(actor, list.id, metric.id)).toEqual({ alreadyInList: true, recipients: [] });
  });
});

describe("publishing a Release", () => {
  it("copies the latest value with a reason; a changed value reaches nobody before the next Release", async () => {
    const { w, actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    await expect(publishRelease(actor, list.id, metric.id, "  ")).rejects.toBeInstanceOf(Refused);
    expect(await publishRelease(actor, list.id, metric.id, "New price list")).toMatchObject({ version: 1 });
    await w.value(metric.id, "2026-02-01", 15);
    const before = await getReleaseList(actor, list.id);
    expect(before.releases).toHaveLength(1);
    expect(before.items[0].latest).toMatchObject({ version: 1, value: 12, periodStart: "2026-01-01", reason: "New price list", metricName: "Surcharge" });
    expect(await publishRelease(actor, list.id, metric.id, "Raised")).toMatchObject({ version: 2 });
    expect((await getReleaseList(actor, list.id)).items[0].latest).toMatchObject({ version: 2, value: 15, periodStart: "2026-02-01" });
  });

  it("refuses a Metric that is not in the list or has no value", async () => {
    const { w, owner, actor, metric, other } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    await expect(publishRelease(actor, list.id, other.id, "x")).rejects.toBeInstanceOf(Refused);
    const empty = await w.metric(owner, { name: "No value" });
    await addMetricToReleaseList(actor, list.id, empty.id);
    await expect(publishRelease(actor, list.id, empty.id, "x")).rejects.toBeInstanceOf(Refused);
  });

  it("cannot be edited once released, but can be withdrawn once, with a reason", async () => {
    const { actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    const release = await publishRelease(actor, list.id, metric.id, "First");
    for (const patch of [{ value: 99 }, { reason: "Changed" }, { version: 7 }, { period_start: "2020-01-01" }, { metric_name: "Other" }]) {
      expect((await db().from("releases").update(patch).eq("id", release.id)).error?.message).toMatch(/cannot be edited/);
    }
    await expect(withdrawRelease(actor, release.id, " ")).rejects.toBeInstanceOf(Refused);
    await withdrawRelease(actor, release.id, "Wrong number");
    const detail = await getReleaseList(actor, list.id);
    expect(detail.releases[0].withdrawn).toMatchObject({ reason: "Wrong number" });
    expect(detail.items[0].latest).toBeNull();
    await expect(withdrawRelease(actor, release.id, "Again")).rejects.toBeInstanceOf(Refused);
    expect((await db().from("releases").update({ withdrawn_reason: "Edited" }).eq("id", release.id)).error?.message).toMatch(/cannot be edited/);
  });
});

describe("Owner only", () => {
  it("refuses every operation to an Admin, a Member, a Guest and a key", async () => {
    const { w, actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "Mine", metricId: metric.id });
    const release = await publishRelease(actor, list.id, metric.id, "First");
    const key = { ...actor, key: { id: "1", scopes: ["metrics:read"] } } as unknown as typeof actor;
    const others = [
      w.actor(await w.person("admin"), "admin"), w.actor(await w.person("member"), "member"), w.actor(await w.person("guest"), "guest"), key,
    ];
    for (const who of others) {
      await expect(createReleaseList(who, { name: "x" })).rejects.toBeInstanceOf(Forbidden);
      await expect(addMetricToReleaseList(who, list.id, metric.id)).rejects.toBeInstanceOf(Forbidden);
      await expect(previewAddMetricToReleaseList(who, list.id, metric.id)).rejects.toBeInstanceOf(Forbidden);
      await expect(publishRelease(who, list.id, metric.id, "x")).rejects.toBeInstanceOf(Forbidden);
      await expect(withdrawRelease(who, release.id, "x")).rejects.toBeInstanceOf(Forbidden);
      await expect(listReleaseLists(who)).rejects.toBeInstanceOf(Forbidden);
      await expect(getReleaseList(who, list.id)).rejects.toBeInstanceOf(Forbidden);
    }
  });

  it("keeps one Owner's lists from another Owner of the same Workspace", async () => {
    const { w, actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "Mine", metricId: metric.id });
    const release = await publishRelease(actor, list.id, metric.id, "First");
    const second = w.actor(await w.person("owner"), "owner");
    expect(await listReleaseLists(second)).toEqual([]);
    await expect(getReleaseList(second, list.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(addMetricToReleaseList(second, list.id, metric.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(publishRelease(second, list.id, metric.id, "x")).rejects.toBeInstanceOf(Forbidden);
    await expect(withdrawRelease(second, release.id, "x")).rejects.toBeInstanceOf(Forbidden);
  });

  it("keeps a Workspace's lists from another Workspace", async () => {
    const { actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "Mine", metricId: metric.id });
    const elsewhere = await setup();
    await expect(getReleaseList(elsewhere.actor, list.id)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("Feature Access lapse", () => {
  it("never stops without Ziffr Cloud, and an Installation then has every operation", async () => {
    const { actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    await expect(publishRelease(actor, list.id, metric.id, "x")).resolves.toBeTruthy();
  });

  it("stops creating, adding and publishing when access is off", async () => {
    const { owner, actor, metric, other } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    await cloud(owner, false);
    await expect(createReleaseList(actor, { name: "New" })).rejects.toBeInstanceOf(FeatureUnavailable);
    await expect(addMetricToReleaseList(actor, list.id, other.id)).rejects.toBeInstanceOf(FeatureUnavailable);
    await expect(publishRelease(actor, list.id, metric.id, "x")).rejects.toBeInstanceOf(FeatureUnavailable);
    expect((await getReleaseList(actor, list.id)).releases).toEqual([]);
  });

  it("never stops reading, previewing or withdrawing a number, even when access has lapsed", async () => {
    const { owner, actor, metric, other } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    const release = await publishRelease(actor, list.id, metric.id, "First");
    await cloud(owner, false);
    expect(await listReleaseLists(actor)).toHaveLength(1);
    expect((await getReleaseList(actor, list.id)).releases).toHaveLength(1);
    await expect(previewAddMetricToReleaseList(actor, list.id, other.id)).resolves.toMatchObject({ alreadyInList: false });
    await expect(withdrawRelease(actor, release.id, "Wrong")).resolves.toBeUndefined();
    expect((await getReleaseList(actor, list.id)).releases[0].withdrawn).toMatchObject({ reason: "Wrong" });
    // Access returns: publishing works again.
    await cloud(owner, true);
    await expect(publishRelease(actor, list.id, metric.id, "Again")).resolves.toMatchObject({ version: 2 });
  });
});

describe("sealing", () => {
  it("keeps a list's name, a Recipient's address and a Release's words and value sealed at rest, and reads them back", async () => {
    sealing();
    const { w, actor, metric } = await setup();
    const words = `marker-${crypto.randomUUID().slice(0, 8)}`;
    const list = await createReleaseList(actor, { name: `List ${words}`, metricId: metric.id });
    await recipient(w.id, list.id, `${words}@acme.test`, "active");
    const release = await publishRelease(actor, list.id, metric.id, `Why ${words}`);
    await withdrawRelease(actor, release.id, `Wrong ${words}`);
    const stored = (await db().from("release_lists").select("name").eq("id", list.id).single().throwOnError()).data!;
    const mail = (await db().from("release_list_recipients").select("email").eq("list_id", list.id).single().throwOnError()).data!;
    const rel = (await db().from("releases").select("metric_name, reason, withdrawn_reason, value, value_sealed").eq("id", release.id).single().throwOnError()).data!;
    for (const text of [stored.name, mail.email, rel.metric_name, rel.reason, rel.withdrawn_reason, rel.value_sealed]) expect(text).toMatch(/^w1\./);
    expect(rel.value).toBeNull();
    expect(JSON.stringify([stored, mail, rel])).not.toContain(words);
    const detail = await getReleaseList(actor, list.id);
    expect(detail.name).toBe(`List ${words}`);
    expect(detail.recipients).toEqual([`${words}@acme.test`]);
    expect(detail.releases[0]).toMatchObject({ metricName: "Surcharge", value: 12, reason: `Why ${words}`, withdrawn: { reason: `Wrong ${words}` } });
  });

  it("lets the re-encryption job seal a Release written in clear, and nothing else change it", async () => {
    const { actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    const release = await publishRelease(actor, list.id, metric.id, "First");
    sealing();
    const sealed = await sealRow("releases", (await db().from("releases").select("workspace_id").eq("id", release.id).single().throwOnError()).data!.workspace_id as string, { id: release.id, metric_name: "Surcharge", reason: "First" });
    expect((await db().from("releases").update({ metric_name: sealed.metric_name, reason: sealed.reason }).eq("id", release.id)).error).toBeNull();
    expect((await db().from("releases").update({ reason: "Plain words again" }).eq("id", release.id)).error?.message).toMatch(/cannot be edited/);
  });
});

describe("what a Release shows the Owner", () => {
  it("hides the Releases of a Metric the Owner no longer sees, and keeps those of a Metric that was deleted", async () => {
    const { w, owner, actor, metric, other } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    await addMetricToReleaseList(actor, list.id, other.id);
    await publishRelease(actor, list.id, metric.id, "One");
    await publishRelease(actor, list.id, other.id, "Two");
    // The Metric passes to somebody else, and a Workspace Role grants the Owner no sight of it.
    const member = await w.person("member");
    await db().from("metrics").update({ owner_id: member }).eq("id", other.id).throwOnError();
    const seen = await getReleaseList(actor, list.id);
    expect(seen.items.map((i) => i.metricId)).toEqual([metric.id]);
    expect(seen.releases.map((r) => r.metricName)).toEqual(["Surcharge"]);
    // A deleted Metric leaves the Owner's own record, still named as it was published.
    await db().from("metrics").update({ owner_id: owner }).eq("id", other.id).throwOnError();
    await db().from("metrics").delete().eq("id", other.id).throwOnError();
    const after = await getReleaseList(actor, list.id);
    expect(after.releases.map((r) => [r.metricId, r.metricName]).sort()).toEqual([[null, "Factor"], [metric.id, "Surcharge"]]);
  });
});

describe("only a final value is published", () => {
  it("refuses a value that waits for Approval, was sent back, or is a running total, and a Metric worked out from others", async () => {
    const { w, owner, actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    for (const [state, so_far] of [["approval", false], ["submitted", false], ["submitted", true]] as const) {
      await db().from("period_states").delete().eq("metric_id", metric.id).throwOnError();
      await db().from("period_states").insert({ metric_id: metric.id, period_start: "2026-01-01", state, so_far, workspace_id: w.id }).throwOnError();
      await expect(publishRelease(actor, list.id, metric.id, "x")).rejects.toThrow(/not final/);
    }
    await db().from("period_states").delete().eq("metric_id", metric.id).throwOnError();
    await db().from("period_states").insert({ metric_id: metric.id, period_start: "2026-01-01", state: "locked", workspace_id: w.id }).throwOnError();
    await expect(publishRelease(actor, list.id, metric.id, "x")).resolves.toMatchObject({ version: 1 });
    const derived = await w.metric(owner, { name: "Double", formula: `{${metric.slug}} * 2` });
    await addMetricToReleaseList(actor, list.id, derived.id);
    await expect(publishRelease(actor, list.id, derived.id, "x")).rejects.toBeInstanceOf(Refused);
  });
});

describe("a Release is not deleted or emptied by hand", () => {
  it("refuses to delete one, or to empty its Metric by an update, but lets the Metric's deletion and the list's cascade through", async () => {
    const { actor, metric, other } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    await addMetricToReleaseList(actor, list.id, other.id);
    const one = await publishRelease(actor, list.id, metric.id, "One");
    await publishRelease(actor, list.id, other.id, "Two");
    expect((await db().from("releases").delete().eq("id", one.id)).error?.message).toMatch(/cannot be deleted/);
    expect((await db().from("releases").update({ metric_id: null }).eq("id", one.id)).error?.message).toMatch(/cannot be edited/);
    await db().from("metrics").delete().eq("id", other.id).throwOnError();
    expect((await db().from("releases").select("id, metric_id").eq("list_id", list.id).throwOnError()).data).toHaveLength(2);
    // The cascade from the list (as from its Owner or Workspace) is allowed.
    await db().from("release_lists").delete().eq("id", list.id).throwOnError();
    expect((await db().from("releases").select("id").eq("list_id", list.id).throwOnError()).data).toEqual([]);
  });

  it("lets a Workspace's deletion through, whichever of its lists and Releases the cascade reaches first", async () => {
    const { w, actor, metric } = await setup();
    const list = await createReleaseList(actor, { name: "L", metricId: metric.id });
    await publishRelease(actor, list.id, metric.id, "One");
    await db().from("workspaces").delete().eq("id", w.id).throwOnError();
    expect((await db().from("releases").select("id").eq("list_id", list.id).throwOnError()).data).toEqual([]);
  });

  // TRUNCATE is refused by a statement trigger; PostgREST cannot issue one, so it is checked by the upgrade test's SQL.
});

describe("who counts as an Owner", () => {
  it("refuses an Actor that says it stands in for somebody", async () => {
    const { actor } = await setup();
    const standIn = { ...actor, standsIn: "someone" } as unknown as typeof actor;
    await expect(createReleaseList(standIn, { name: "x" })).rejects.toBeInstanceOf(Forbidden);
    await expect(listReleaseLists(standIn)).rejects.toBeInstanceOf(Forbidden);
  });
});
