// Every change an Installation Admin makes needs a recent sign-in (GLOSSARY: Installation Admin). Each call below is made by
// an admin whose sign-in is old, with made-up arguments: the refusal comes before the arguments are looked at. Partners and
// feedback review need their switches on, so their own tests (showcase-service, feedback-review) hold that case.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { StaleSignIn } from "./installation-admins";
import { cancelWaitingDeletion } from "./installation-deletions";
import { startReplyTest } from "./installation-replies";
import { checkTelegram, sendTestEmail } from "./installation-settings";
import { startTelegramTest } from "./installation-telegram-test";
import { signOutUser } from "./installation-users";
import { receiveTestEmail } from "./mailbox-test";
import { liftMailBlock } from "./ses-feedback";
import { assertShowcaseChangeIsRecent } from "./showcase-service";
import { installationAdmin } from "./test/db-fixtures";

let admin: Awaited<ReturnType<typeof installationAdmin>>;
beforeAll(async () => { admin = await installationAdmin(); });
afterAll(async () => { await admin.cleanup(); });

describe("an Installation Admin with an old sign-in", () => {
  const id = randomUUID();
  const old = () => ({ personId: admin.actor.personId, signedInAt: new Date(Date.now() - 9 * 3_600_000).toISOString() });

  it.each<[string, () => Promise<unknown>]>([
    ["lifting a mail block", () => liftMailBlock(old(), "someone@example.com")],
    ["changing a Showcase Partner's things without being one of its people", () => assertShowcaseChangeIsRecent({ ...old(), partnerId: id })],
    ["checking the Telegram bot", () => checkTelegram(old())],
    ["sending a test email", () => sendTestEmail(old())],
    ["testing Telegram answers", () => startTelegramTest(old())],
    ["testing the mailbox", () => receiveTestEmail(old())],
    ["testing replies", () => startReplyTest(old())],
    ["signing a User out", () => signOutUser(old(), id)],
    ["cancelling a waiting deletion", () => cancelWaitingDeletion(old(), "person", id)],
  ])("is refused: %s", async (_, change) => {
    await expect(change()).rejects.toBeInstanceOf(StaleSignIn);
  });
});
