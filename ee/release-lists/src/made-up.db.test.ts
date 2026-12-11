// Release Lists and a made-up person (spec 0101 decision 36; GLOSSARY: Showcase Visit): a visitor of a Showcase is a made-up person and may
// not reach any Release List write, because some of them send mail to real addresses.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { inviteRecipient, revokeRecipient } from "./recipients";
import { startPublisherDomain, verifyPublisherDomain, removePublisherDomain } from "./publisher-domain";
import { createReleaseList, publishRelease, withdrawRelease } from "./release-lists";
import { sendReleaseNotices } from "./release-notices";
import { setReleaseReminder } from "./release-reminders";

let ws: Awaited<ReturnType<typeof workspace>>;
beforeAll(async () => { ws = await workspace("Made-up refusals", { practice: true }); await ws.person("owner", { id: ws.practiceFor! }); });
afterAll(async () => { await ws.cleanup(); });

describe("a made-up person and Release Lists", () => {
  it("every write refuses before anything is touched", async () => {
    const p = await ws.madeUp("admin");
    const a = { personId: p, workspaceId: ws.id, role: "owner" } as never;
    const calls: [string, () => Promise<unknown>][] = [
      ["createReleaseList", () => createReleaseList(a, { name: "L" })],
      ["publishRelease", () => publishRelease(a, "x", 1, "r")],
      ["withdrawRelease", () => withdrawRelease(a, "x", "r")],
      ["inviteRecipient", () => inviteRecipient(a, "x", "real@person.example", {} as never)],
      ["revokeRecipient", () => revokeRecipient(a, "x")],
      ["startPublisherDomain", () => startPublisherDomain(a, { domain: "person.example" })],
      ["verifyPublisherDomain", () => verifyPublisherDomain(a)],
      ["removePublisherDomain", () => removePublisherDomain(a)],
      ["sendReleaseNotices", () => sendReleaseNotices(a, "x", {} as never)],
      ["setReleaseReminder", () => setReleaseReminder(a, "x", "week")],
    ];
    for (const [name, call] of calls) await expect(call(), name).rejects.toThrow(/made-up person cannot/);
  });
});
