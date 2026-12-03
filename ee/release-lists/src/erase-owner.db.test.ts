// Erasing an Owner against the real database (spec 0081 decision 16; GLOSSARY: Release List): the list and its Releases stay,
// the person's id goes, the list is ended and tells nobody; a Recipient keeps what they were given. A Workspace that goes
// with its only member takes its lists with it, as before.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { mailboxKey } from "@ziffr/core/mail";
import { sealRow } from "@ziffr/core/sealed-columns";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { exactHashOf } from "./recipient-rules";
import { recipientLists } from "./recipient-reader";
import { getReleaseList, listReleaseLists, publishRelease, withdrawRelease, addMetricToReleaseList } from "./release-lists";
import { getReleaseNoticeStatus, sendReleaseNotices } from "./release-notices";
import { eraseRecipientData } from "./recipients";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const tag = () => crypto.randomUUID().slice(0, 8);

async function setup(withSecondOwner: boolean) {
  const w = await workspace("Erase an Owner");
  cleanups.push(w.cleanup);
  const address = `erase-owner-${tag()}@gone.test`;
  const owner = await w.person("owner", { email: address });
  const second = withSecondOwner ? await w.person("owner") : null;
  const metric = await w.metric(owner, { name: "Surcharge" });
  await w.value(metric.id, "2026-01-01", 12);
  const listId = crypto.randomUUID();
  await db().from("release_lists").insert(await sealRow("release_lists", w.id, { id: listId, workspace_id: w.id, owner_id: owner, name: "Prices" })).throwOnError();
  await db().from("release_list_items").insert({ workspace_id: w.id, list_id: listId, metric_id: metric.id, position: 1, added_by: owner }).throwOnError();
  const releaseId = crypto.randomUUID();
  await db().from("releases").insert(await sealRow("releases", w.id, { id: releaseId, workspace_id: w.id, list_id: listId, metric_id: metric.id, version: 1, metric_name: "Surcharge", unit: "", format: "number", decimals: 0, period_start: "2026-01-01", value: 12, reason: "New price", published_by: owner })).throwOnError();
  const reader = `reader-${tag()}@acme.test`;
  const recipientId = crypto.randomUUID();
  await db().from("release_list_recipients").insert(await sealRow("release_list_recipients", w.id, {
    id: recipientId, workspace_id: w.id, list_id: listId, email: reader, address_hash: createHash("sha256").update(mailboxKey(reader), "utf8").digest("hex"), exact_hash: exactHashOf(reader),
    status: "active", activated_at: new Date().toISOString(), invited_mail_at: new Date().toISOString(), invited_by: owner,
  })).throwOnError();
  const erase = async () => {
    await w.dropMember(owner);
    await db().rpc("erase_person", { p_person: owner, p_address: address, p_mailbox: mailboxKey(address), p_sign_in_key: "none", p_server_admins: [] }).throwOnError();
  };
  return { w, owner, second, metricId: metric.id, listId, releaseId, reader, recipientId, erase };
}

describe("erasing an Owner while another Owner remains", () => {
  it("keeps the list and its Release, ends the list and empties the person", async () => {
    const s = await setup(true);
    await s.erase();
    const list = await db().from("release_lists").select("owner_id, ended_at").eq("id", s.listId).single();
    expect(list.data).toMatchObject({ owner_id: null });
    expect(list.data!.ended_at).not.toBeNull();
    const release = await db().from("releases").select("published_by").eq("id", s.releaseId).single();
    expect(release.data!.published_by).toBeNull();
    const item = await db().from("release_list_items").select("added_by").eq("list_id", s.listId).single();
    expect(item.data!.added_by).toBeNull();
    expect((await db().from("release_list_recipients").select("invited_by").eq("id", s.recipientId).single()).data!.invited_by).toBeNull();
  });

  it("lets the other Owner read it and withdraw, but publish, add and tell nothing", async () => {
    const s = await setup(true);
    await s.erase();
    const other = s.w.actor(s.second!);
    // A Release shows only for a Metric the reading Owner sees: the Metric is shared with them first.
    expect((await getReleaseList(other, s.listId)).releases).toHaveLength(0);
    await s.w.share(s.metricId, s.second!);
    expect(await listReleaseLists(other)).toMatchObject([{ id: s.listId, ended: true }]);
    const detail = await getReleaseList(other, s.listId);
    expect(detail.ended).toBe(true);
    expect(detail.releases).toHaveLength(1);
    await expect(publishRelease(other, s.listId, s.metricId, "again")).rejects.toThrow(Refused);
    await expect(addMetricToReleaseList(other, s.listId, s.metricId, true)).rejects.toThrow(Refused);
    await expect(sendReleaseNotices(other, s.releaseId, { base: "https://ziffr.test" })).rejects.toThrow(/ended/);
    expect((await db().from("release_notices").select("id").eq("release_id", s.releaseId)).data).toHaveLength(0);
    await withdrawRelease(other, s.releaseId, "Wrong number");
    expect((await db().from("releases").select("withdrawn_at").eq("id", s.releaseId).single()).data!.withdrawn_at).not.toBeNull();
  });

  it("lets a Recipient read the earlier Release and tells them the list ended", async () => {
    const s = await setup(true);
    await s.erase();
    const lists = await recipientLists({ recipient: true, addressHash: exactHashOf(s.reader), anchorId: s.recipientId });
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatchObject({ ended: true, from: null });
    expect(lists[0].numbers[0].current).toMatchObject({ metricName: "Surcharge", value: 12 });
  });

  it("does not let an ended list be made live again", async () => {
    const s = await setup(true);
    await s.erase();
    const back = await db().from("release_lists").update({ owner_id: s.second!, ended_at: null }).eq("id", s.listId);
    expect(back.error).not.toBeNull();
  });
});

describe("an ended list and the other Owner", () => {
  it("erases a Recipient's data on an ended list, and the Recipient can read nothing after", async () => {
    const s = await setup(true);
    await s.erase();
    const other = s.w.actor(s.second!);
    const wsId = s.w.id;
    const inserts = [
      db().from("release_confirmations").insert({ workspace_id: wsId, release_id: s.releaseId, recipient_id: s.recipientId }),
      db().from("recipient_sign_ins").insert({ workspace_id: wsId, recipient_id: s.recipientId, code_hash: "a".repeat(64), nonce_hash: "b".repeat(64), expires_at: new Date(Date.now() + 60_000).toISOString() }),
      db().from("recipient_sessions").insert({ workspace_id: wsId, recipient_id: s.recipientId, token_hash: "c".repeat(64), expires_at: new Date(Date.now() + 60_000).toISOString() }),
    ];
    for (const i of inserts) await i.throwOnError();
    expect(await eraseRecipientData(other, s.recipientId)).toBe(1);
    for (const t of ["release_list_recipients", "release_confirmations", "recipient_sign_ins", "recipient_sessions"] as const) {
      expect((await db().from(t).select("*").eq(t === "release_list_recipients" ? "id" : "recipient_id", s.recipientId)).data).toHaveLength(0);
    }
    expect(await recipientLists({ recipient: true, addressHash: exactHashOf(s.reader), anchorId: s.recipientId })).toEqual([]);
    // Nothing left to erase is no success.
    await expect(eraseRecipientData(other, s.recipientId)).rejects.toThrow();
  });

  it("shows and withdraws a Release only for a Metric the other Owner sees", async () => {
    const s = await setup(true);
    await s.erase();
    const other = s.w.actor(s.second!);
    expect((await getReleaseList(other, s.listId)).releases).toHaveLength(0);
    await expect(withdrawRelease(other, s.releaseId, "No")).rejects.toThrow(Forbidden);
    await expect(getReleaseNoticeStatus(other, s.releaseId)).rejects.toThrow(Forbidden);
    await s.w.share(s.metricId, s.second!);
    expect((await getReleaseList(other, s.listId)).releases).toHaveLength(1);
    await expect(getReleaseNoticeStatus(other, s.releaseId)).resolves.toBeDefined();
    await withdrawRelease(other, s.releaseId, "Wrong number");
  });

  it("hides and cannot withdraw a Release of a deleted Metric", async () => {
    const s = await setup(true);
    await s.w.share(s.metricId, s.second!);
    await s.erase();
    await db().from("metrics").delete().eq("id", s.metricId).throwOnError();
    const rel = await db().from("releases").select("metric_id, withdrawn_at").eq("id", s.releaseId).single();
    expect(rel.data!.metric_id).toBeNull();
    const other = s.w.actor(s.second!);
    expect((await getReleaseList(other, s.listId)).releases).toHaveLength(0);
    await expect(withdrawRelease(other, s.releaseId, "No")).rejects.toThrow(Forbidden);
    await expect(getReleaseNoticeStatus(other, s.releaseId)).rejects.toThrow(Forbidden);
  });
});

describe("deleting a profile", () => {
  it("ends the list and keeps its Releases instead of deleting them", async () => {
    const w = await workspace("Delete a profile");
    cleanups.push(w.cleanup);
    const lone = await w.person("owner");
    const listId = crypto.randomUUID();
    await db().from("release_lists").insert(await sealRow("release_lists", w.id, { id: listId, workspace_id: w.id, owner_id: lone, name: "Mine" })).throwOnError();
    await w.person("owner");
    await w.dropMember(lone);
    await db().from("profiles").delete().eq("id", lone).throwOnError();
    const list = await db().from("release_lists").select("owner_id, ended_at").eq("id", listId).single();
    expect(list.data!.owner_id).toBeNull();
    expect(list.data!.ended_at).not.toBeNull();
    // A list with no Owner and not ended cannot exist.
    expect((await db().from("release_lists").insert({ workspace_id: w.id, owner_id: null, name: "x" })).error).not.toBeNull();
  });
});

describe("erasing the only member", () => {
  it("deletes the Workspace's lists and Releases as before", async () => {
    const s = await setup(false);
    await db().from("workspaces").delete().eq("id", s.w.id).throwOnError();
    // The Workspace went first (a person must be a member of none to be erased); the lists went with it.
    await s.erase();
    expect((await db().from("release_lists").select("id").eq("id", s.listId)).data).toHaveLength(0);
    expect((await db().from("releases").select("id").eq("id", s.releaseId)).data).toHaveLength(0);
  });
});
