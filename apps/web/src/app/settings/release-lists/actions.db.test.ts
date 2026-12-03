// The Owner's Release Lists actions (spec 0081, GLOSSARY: Release List, Publisher Domain): every one refuses a Member, an
// Admin and a Guest in the core's own words, and refuses what a browser may send wrongly (ids, lengths) before the core is
// asked. That the demo refuses every write is in the demo's own table (app/demo-read-only.db.test.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { workspace } from "@ziffr/core/test/db-fixtures";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
// The signed-in person stands in: sessions are proven in sign-in's own tests.
const acting: { actor: Actor | null } = { actor: null };
vi.mock("@/lib/viewer", () => ({ currentActor: async () => acting.actor }));
import { addMetric, checkDomain, eraseRecipient, hideEverything, invite, revokeAccess, makeList, previewAddMetric, publish, releaseDomain, sendNoticesAgain, startDomain, withdraw } from "./actions";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const ID = "00000000-0000-4000-8000-000000000001";
const refused = (r: unknown) => expect(r).toEqual({ error: expect.any(String) });

describe("Release Lists actions", () => {
  it("refuse a Member, an Admin and a Guest", async () => {
    const w = await workspace("Release actions"); cleanups.push(w.cleanup);
    const people = [w.actor(await w.person("member"), "member"), w.actor(await w.person("admin"), "admin"), w.actor(await w.person("guest"), "guest")];
    for (const actor of people) {
      acting.actor = actor;
      const answers = [
        await startDomain("example.test"), await checkDomain(), await releaseDomain(), await makeList("Board"),
        await previewAddMetric(ID, 1), await addMetric(ID, 1, true), await publish(ID, 1, "New"), await withdraw(ID, "Wrong"), await sendNoticesAgain(ID),
        await invite(ID, "reader@example.test"), await revokeAccess(ID, true), await hideEverything(ID), await eraseRecipient(ID),
      ];
      for (const a of answers) expect(a).toEqual({ error: "Only an Owner can do this." });
    }
  });

  it("refuse a wrong shape before asking the core", async () => {
    const w = await workspace("Release shapes"); cleanups.push(w.cleanup);
    acting.actor = w.actor(await w.person("owner"), "owner");
    refused(await startDomain(""));
    refused(await startDomain("a".repeat(300)));
    refused(await makeList("x".repeat(121)));
    refused(await previewAddMetric("not-an-id", 1));
    refused(await addMetric(ID, 1.5, false));
    refused(await publish(ID, 1, ""));
    refused(await publish(ID, 1, "r".repeat(501)));
    refused(await withdraw("../etc", "Wrong"));
    refused(await sendNoticesAgain("not-an-id"));
    refused(await invite("not-an-id", "reader@example.test"));
    refused(await invite(ID, ""));
    refused(await invite(ID, `${"a".repeat(250)}@example.test`));
    refused(await invite(ID, "a@example.test, b@example.test"));
    refused(await invite(ID, "a@example.test\nBcc: b@example.test"));
    refused(await invite(ID, "no-at-sign"));
    refused(await revokeAccess("../etc", false));
    refused(await hideEverything("not-an-id"));
    refused(await eraseRecipient("not-an-id"));
  });
});
