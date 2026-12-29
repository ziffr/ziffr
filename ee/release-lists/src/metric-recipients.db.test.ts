// The outside Recipients of one Metric (ticket #2019) against the real database: who may ask, and what each asker is told.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { mailboxKey } from "@ziffr/core/mail";
import { sealRow } from "@ziffr/core/sealed-columns";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { releaseRecipientsOfMetric } from "./metric-recipients";
import { exactHashOf } from "./recipient-rules";
import { createReleaseList } from "./release-lists";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function recipient(workspaceId: string, listId: string, email: string, status: string) {
  const row = await sealRow("release_list_recipients", workspaceId, { id: crypto.randomUUID(), workspace_id: workspaceId, list_id: listId, email, address_hash: createHash("sha256").update(mailboxKey(email), "utf8").digest("hex"), exact_hash: exactHashOf(email), status, ...(status === "revoked" ? { revoked_at: new Date().toISOString() } : {}) });
  await db().from("release_list_recipients").insert(row).throwOnError();
}

describe("releaseRecipientsOfMetric", () => {
  it("gives the list's Owner the addresses, another Owner only how many, and refuses the rest", async () => {
    const w = await workspace("Metric recipients");
    cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    const second = await w.person("owner");
    const viewer = await w.person("member");
    const metric = await w.metric(owner, { name: "Surcharge" });
    await w.share(metric.id, second);
    await w.share(metric.id, viewer);
    const list = await createReleaseList(w.actor(owner), { name: "Customers", metricId: metric.id });
    await recipient(w.id, list.id, "a@example.com", "active");
    await recipient(w.id, list.id, "gone@example.com", "revoked");

    expect(await releaseRecipientsOfMetric(w.actor(owner), metric.id)).toEqual({ named: [{ email: "a@example.com", list: "Customers", current: true }], others: 0 });
    expect(await releaseRecipientsOfMetric(w.actor(second), metric.id)).toEqual({ named: [], others: 1 });
    // The same address on both Owners' lists is still counted as the other's: adding a guessed address confirms nothing.
    const theirs = await createReleaseList(w.actor(second), { name: "Partners", metricId: metric.id });
    await recipient(w.id, theirs.id, "a@example.com", "active");
    expect((await releaseRecipientsOfMetric(w.actor(owner), metric.id)).others).toBe(1);
    await expect(releaseRecipientsOfMetric(w.actor(viewer, "owner"), metric.id)).rejects.toBeInstanceOf(Forbidden);
  });
});
