// Erasing an Owner against the real database (spec 0081 decision 16; GLOSSARY: Release List): the list and its Releases stay,
// the person's id goes, the list is ended and tells nobody; a Recipient keeps what they were given. A Workspace that goes
// with its only member takes its lists with it, as before.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { mailboxKey } from "@ziffr/core/mail";
import { sealRow } from "@ziffr/core/sealed-columns";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { exactHashOf } from "./recipient-rules";
import { recipientLists } from "./recipient-reader";
import { getReleaseList, listReleaseLists, publishRelease, withdrawRelease, addMetricToReleaseList } from "./release-lists";
import { sendReleaseNotices } from "./release-notices";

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
