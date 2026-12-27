// Channel Tests (spec 0129; GLOSSARY: Channel Test, Test Message, Connection). A person presses "Send a test message" on a
// channel's row: Ziffr sends them one short message through that channel and asks them to reply. Their own reply makes the row
// show a check mark: the channel reaches them and they reach Ziffr.
// Security: like a Test Message this makes Ziffr message a person on a person's press, so it reaches nobody else. No input names
// a recipient, an address or an account: the recipient is the acting person, and the text is fixed words with their first name.
// Never through an Access Key, in the demo, in a Practice Workspace (closed: nothing reaches a channel) or for a Guest. The send goes the normal way (Outbox, held-back rules, blocks) and counts in the Test Message limit. A reply counts only from the person's own linked account (an email: the
// address the test went to), on that channel, in that Workspace, within a day; it is consumed by the test and never read as a
// number. A person reads only their own channels' state: a channel is about one person's account, so the page asks through
// `channelTestsOf`, which takes the acting person and returns nobody else's. The Audit Log keeps the channel, never an address.
import { mailName } from "./mail-links";
import { Forbidden, type Actor } from "./actor";
import { recordAudit, audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { deliverTest } from "./deliveries";
import { addressIn, brandedParts, mailOn, sendMail, type MailTransport } from "./mail";
import { isPracticeWorkspace } from "./practice";
import { reachOf } from "./prompt-reach";
import { teamsSends } from "./teams-send";
import { whatsAppSends } from "./whatsapp-send";
import { limitWords } from "./test-message-words";
import { answerReadingOf } from "./workspace-settings";
import {
  CHANNEL_TEST_PLAIN_MINUTES, CHANNEL_TEST_SUBJECT, CHANNEL_TEST_THANKS, CHANNEL_TEST_CHANNELS, channelTestText, isChannelTestChannel,
  type ChannelTestChannel, type ChannelTestState,
} from "./channel-test-words";
import { CONNECTORS } from "./connectors/index";

/** What a press came to: the test is waiting for the reply, or nothing was sent (a limit, a channel that is not set up, a hold) with why. */
export type ChannelTestStart = { state: "sent" | "queued" | "kept" | "limited"; note: string | null; resetsAt: string | null };

/** One channel's row for one person: the state of the latest test, when it was sent and answered, and the address an email went to. */
export type ChannelTestRow = {
  channel: ChannelTestChannel; state: ChannelTestState; sentAt: string | null; repliedAt: string | null;
  /** The person's own address, for an email test only. */
  address: string | null;
};

/** A test still waiting for its reply: a wrong sender does not end it, so the right reply still counts. */
const OPEN = ["waiting", "wrong_sender", "unverified"];

const THANKS_LANGUAGE = async (workspaceId: string): Promise<"en" | "de"> => {
  const { languages } = await answerReadingOf(workspaceId);
  return languages[0] === "de" ? "de" : "en";
};

/** The reason this channel cannot reach this person now; null when it can. Teams and WhatsApp are read from the same place a Prompt is. */
async function reasonMissing(ws: string, personId: string, channel: ChannelTestChannel): Promise<string | null> {
  if (channel === "teams") return !(await teamsSends(ws)) ? "Microsoft Teams is not connected in this Workspace yet. An Owner or Admin adds it on the Connections page." : (await reachOf(ws, personId)).teams ? null : "Teams does not know you yet. Link your Teams account on the Connections page.";
  if (channel === "whatsapp") return !(await whatsAppSends(ws)) ? "WhatsApp is not connected in this Workspace yet. An Owner or Admin adds it on the Connections page." : (await reachOf(ws, personId)).whatsapp ? null : "You have not connected WhatsApp yet. Connect it on the Connections page.";
  return (await import("./test-message")).missing(ws, personId, channel);
}

/** Sends the actor a Channel Test by one channel, to themself and nobody else, and asks them to reply. The earlier waiting test of
 * this channel ends. Refused for an Access Key, in the demo, for a Guest and for anything that is not one of the five channels. */
export async function startChannelTest(actor: Actor, channel: unknown): Promise<ChannelTestStart> {
  if (actor.key) throw new Forbidden();
  refuseInDemo(actor);
  // Loaded here, not at the top: the inbound code of every channel imports this file, and the send path imports those in turn.
  // A Practice Workspace is closed: nothing in it reaches a real channel, so there is nothing to test.
  if (await isPracticeWorkspace(actor.workspaceId)) throw new Forbidden("A Nordwind Workspace sends nothing, so there is no channel to test.");
  const { claimSelfSend, maySendToSelf, selfSendOutcome } = await import("./internal/self-send");
  if (!isChannelTestChannel(channel)) throw new Forbidden("Choose email, Slack, Telegram, Teams or WhatsApp.");
  // The membership is read again: a Guest, or someone who left, sends nothing (the role on the Actor may be old).
  if (!(await maySendToSelf(actor.workspaceId, actor.personId))) throw new Forbidden("Guests cannot send test messages.");
  const stopped = (note: string): ChannelTestStart => ({ state: "kept", note, resetsAt: null });
  // The limit is claimed before anything that asks an outside service (a Teams or WhatsApp lookup), as a Test Message does,
  // so pressing again and again costs a lookup only a few times.
  const claim = await claimSelfSend(actor.workspaceId, actor.personId, channel, "The test message could not be sent. Try again in a moment.");
  if (!claim.ok) return { state: "limited", note: limitWords(claim.limit, claim.resetsAt, Date.now(), claim.perDay), resetsAt: claim.resetsAt };
  const gap = await reasonMissing(actor.workspaceId, actor.personId, channel);
  if (gap) return stopped(gap);
  const [{ data: ws }, { data: me }, language] = await Promise.all([
    db().from("workspaces").select("name").eq("id", actor.workspaceId).maybeSingle(),
    db().from("profiles").select("name").eq("id", actor.personId).maybeSingle(),
    THANKS_LANGUAGE(actor.workspaceId),
  ]);
  // The earlier waiting test ends first (one waiting test per channel), and the new row exists before the message goes, so an
  // email sent at once already finds it to give itself a reply address.
  await db().from("channel_tests").update({ state: "replaced" }).eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("channel", channel).in("state", OPEN);
  const { data: row, error } = await db().from("channel_tests").insert({ workspace_id: actor.workspaceId, person_id: actor.personId, channel }).select("id").single();
  if (error || !row) throw new Error("The test message could not be sent. Try again in a moment.");
  const firstName = String(me?.name ?? "").trim().split(/\s+/)[0] ?? "";
  const deliveryId = await deliverTest(actor.workspaceId, {
    recipientId: actor.personId, subject: CHANNEL_TEST_SUBJECT[language],
    text: channelTestText(channel, { firstName: mailName(firstName), workspaceName: mailName(String(ws?.name ?? "")), language }), via: channel,
  });
  if (deliveryId) await db().from("channel_tests").update({ delivery_id: deliveryId }).eq("id", row.id);
  const { state, note } = await selfSendOutcome(actor.workspaceId, actor.personId, deliveryId, null);
  // Kept in the Outbox (blocked, held back, no way found): nothing waits for a reply that cannot come.
  if (state === "kept") await db().from("channel_tests").update({ state: "replaced" }).eq("id", row.id);
  await audit(actor, { kind: "connector.channel_test_sent", details: { channel, outcome: state } });
  return { state, note, resetsAt: null };
}

/** The actor's own channels' latest tests, one row for each channel that has had one, with a test that ran out shown as such. Only the
 * actor's own rows are read: nobody sees another person's channel. */
export async function channelTestsOf(actor: Actor): Promise<ChannelTestRow[]> {
  const { data } = await db().from("channel_tests").select("channel, state, created_at, expires_at, replied_at")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).order("created_at", { ascending: false }).limit(50);
  const address = await addressIn(actor.workspaceId, actor.personId).catch(() => null);
  const rows: ChannelTestRow[] = [];
  for (const channel of CHANNEL_TEST_CHANNELS) {
    // The newest test that was not ended by a newer press: a replaced test is no news.
    const t = (data ?? []).find((r) => r.channel === channel && r.state !== "replaced");
    if (!t) continue;
    const state: ChannelTestState = OPEN.includes(String(t.state)) && Date.parse(String(t.expires_at)) <= Date.now() ? "expired" : (t.state as ChannelTestState);
    rows.push({ channel, state, sentAt: String(t.created_at), repliedAt: t.replied_at ? String(t.replied_at) : null, address: channel === "email" ? address : null });
  }
  return rows;
}

/** Whether a reply by a channel is the answer to this person's waiting test. Called by each channel's inbound code after it has proved who
 * wrote (their linked account, as linked now). With `deliveryId` it counts only as a reply to the test message itself; without, it is a
 * plain message and counts only within half an hour of the test (so a number sent later is still a number). Returns whether the test
 * took it, which the caller then does not read any further. */
export async function takeChannelTestReply(input: { workspaceId: string; personId: string; channel: ChannelTestChannel; deliveryId?: number | null }): Promise<boolean> {
  const { workspaceId, personId, channel } = input;
  const { data: t } = await db().from("channel_tests").select("id, delivery_id, created_at").eq("workspace_id", workspaceId).eq("person_id", personId)
    .eq("channel", channel).in("state", OPEN).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!t) return false;
  if (input.deliveryId != null) {
    if (t.delivery_id !== input.deliveryId) return false;
  } else if (Date.now() - Date.parse(String(t.created_at)) > CHANNEL_TEST_PLAIN_MINUTES * 60_000) return false;
  // One reply ends it: the write names the waiting state, so two replies at once end it once.
  const { data: ended } = await db().from("channel_tests").update({ state: "works", replied_at: new Date().toISOString() }).eq("id", t.id).in("state", OPEN).select("id");
  if (!ended?.length) return false;
  await recordAudit(workspaceId, personId, { kind: "connector.channel_test_confirmed", details: { channel } });
  return true;
}

/** The test email's reply, from the Delivery it answers: the sender must be the address the test went to. From another address the test
 * stays waiting and the row says so; the caller answers nobody. */
export async function takeChannelTestEmail(d: { id: number; workspace_id: string; recipient_id: string }, email: { from: string | null; verified: boolean; failed?: boolean }): Promise<"works" | "wrong_sender" | "unverified" | "none"> {
  const from = email.from;
  const { data: t } = await db().from("channel_tests").select("id").eq("workspace_id", d.workspace_id).eq("person_id", d.recipient_id).eq("channel", "email")
    .eq("delivery_id", d.id).in("state", OPEN).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!t) return "none";
  const address = await addressIn(d.workspace_id, d.recipient_id);
  // Only mail the receiving provider vouched for confirms, as for any reply: forged mail in the person's name proves nothing. A
  // forged-looking one is refused outright; an unvouched one leaves the test waiting and says so in the row.
  if (email.failed) return "none";
  if (!email.verified) {
    await db().from("channel_tests").update({ state: "unverified" }).eq("id", t.id).in("state", OPEN);
    return "unverified";
  }
  if (!address || !from || from !== address.toLowerCase()) {
    // The state is shown ("Reply from <address>"); the test keeps waiting, so the right reply still counts.
    await db().from("channel_tests").update({ state: "wrong_sender" }).eq("id", t.id).in("state", OPEN);
    return "wrong_sender";
  }
  return (await takeChannelTestReply({ workspaceId: d.workspace_id, personId: d.recipient_id, channel: "email", deliveryId: d.id })) ? "works" : "none";
}

/** The thank-you for a taken reply, in the language the Workspace reads. */
export async function channelTestThanks(workspaceId: string): Promise<string> {
  return CHANNEL_TEST_THANKS[await THANKS_LANGUAGE(workspaceId)];
}

/** The one thank-you by email for a test reply, to the address the test went to (never the sender's), in the Workspace's look. A failure changes
 * nothing: the check mark is already shown. */
export async function sendChannelTestThanks(workspaceId: string, address: string, transport?: MailTransport): Promise<void> {
  try {
    if (!(await mailOn())) return;
    const language = await THANKS_LANGUAGE(workspaceId);
    const text = CHANNEL_TEST_THANKS[language];
    await sendMail({ to: address, subject: CHANNEL_TEST_SUBJECT[language], text, ...(await brandedParts(workspaceId, { text })) }, workspaceId, transport);
  } catch {
    console.error("Channel Test: the thank-you was not sent.");
  }
}

/** The label a channel goes by in messages and rows. */
export const channelLabel = (channel: ChannelTestChannel): string => CONNECTORS[channel].label;
