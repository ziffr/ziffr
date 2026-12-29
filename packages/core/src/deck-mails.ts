// Deck Mails (ticket #2934; GLOSSARY: Deck Mail, Approved Address): Ziffr mails one deck's file (PowerPoint, or PDF where
// this Ziffr can make one, ticket #2732) to one address for a person. An Access Key or assistant with "Send decks" only *prepares* it. It leaves in two ways: the person presses
// Send in Ziffr with their own sign-in, or, for an address that person approved there themselves, the same key that prepared
// it asks, after the person's spoken yes.
//
// What holds, checked here and in the database, never in a screen: no key approves an address or presses Send for the
// person; a key sends only its own prepared mail and only to an exactly approved address; deck, format, recipient and person
// are fixed when it is prepared; it is tried at most once and not after DECK_MAIL_HOURS, a file that could not be made included; the limits are counted under a lock
// (claim_deck_mail). One exception, for PDF only, which another service makes: a try that found it busy built nothing and
// leaves the mail waiting, and a failed build leaves it waiting until DECK_MAIL_PDF_TRIES builds have failed. The words are fixed: nothing a key writes reaches the subject or body. The file is made at the moment
// of sending from what the person may see then, less the slides with a closed Total its address may not be given
// (deck-mail-recipient.ts). Honoured are the stop link in each Deck Mail, the stop link of invitations
// and Mail Blocks (mail.ts): an address under a block this Workspace's mail caused is refused, one under another's looks sent.
//
// A deck a key or an assistant made or changed is mailed by no key, so nothing one wrote leaves without the person's own act:
// their Send in Ziffr, or their save of the deck, which takes the mark off (decks.ts).
//
// Mail to people outside goes from a sender of its own (ZIFFR_DECK_MAIL_FROM), so a complaint about one does not hurt the
// emails Ziffr needs. A hosted Installation mails no deck without it; a self-hosted one falls back to its usual sender.
import { assertScope, can, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { visibleDecks } from "./access";
import { issuer } from "./assistant-connections";
import { ASSISTANT_ACTIONS_PATH } from "./assistant-notices";
import { auditOrRefuse, audit } from "./audit-log";
import { db } from "./db";
import { DECK_PDF_NOT_AVAILABLE, deckPdf, deckPdfAvailable, DeckPdfBusy, DeckPdfFailed } from "./deck-pdf";
import { readDeck, type ReadDeck } from "./deck-read";
import { refuseInDemo } from "./demo";
import { cellsAmong } from "./hierarchy-access";
import { hostedByCloud } from "./installation-days";
import { linkTo } from "./deliveries";
import { MADE_DECKS_ON } from "./made-decks-on";
import { brandedParts, headerSafe, isAddress, mailboxKey, mailboxMark, mailOn, sendMail, sentByLine, type MailTransport } from "./mail";
import { mailName } from "./mail-links";
import { installationIsHosted } from "./organisations";
import { assertMayLeave } from "./practice";
import { openNames } from "./sealed-columns";
import { settingsInEffectFresh } from "./settings-in-effect";
import { assertNotTrial } from "./trials";
import { unsubscribeSigner } from "./unsubscribe-token";
import { workspaceLook } from "./workspace-look";
import { workspaceToday } from "./workspace-clock";

/** Hours a prepared Deck Mail can be sent. */
export const DECK_MAIL_HOURS = 24;
/** Deck Mails one person may send in a Workspace in 24 hours, a failed try counted. */
export const DECK_MAILS_PER_PERSON = 10;
/** Deck Mails all people of one Workspace may send in 24 hours. */
export const DECK_MAILS_PER_WORKSPACE = 50;
/** Deck Mails one mailbox may get in 24 hours, from every Workspace together. */
export const DECK_MAILS_PER_ADDRESS = 5;
/** PDF builds that may fail for one Deck Mail before it is closed. */
export const DECK_MAIL_PDF_TRIES = 3;
/** The largest file a Deck Mail carries: mail servers refuse much more. */
export const DECK_MAIL_FILE_MAX_BYTES = 10 * 1024 * 1024;

/** The kinds of file a Deck Mail can carry. Fixed when the mail is prepared. */
export type DeckMailFormat = "powerpoint" | "pdf";
const FILE_KIND: Record<DeckMailFormat, { word: string; type: string }> = {
  powerpoint: { word: "PowerPoint", type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  pdf: { word: "PDF", type: "application/pdf" },
};
const NOT_FOUND = "That was not found.";
const SES_CONFIGURATION_SET = /^[A-Za-z0-9_-]{1,64}$/;
// A look-alike letter, a zero-width or a direction character would show the person another address than the one mailed.
const PRINTABLE_ASCII = /^[\x21-\x7e]+$/;
const NOTHING_FOR_THEM = "This deck has no slide that address can be given: each shows a Total it may not see. Nothing was sent.";
const GONE = "This mail was already sent or declined, or it is more than a day old. Prepare it again if you still want it.";

const stopSigner = unsubscribeSigner("ziffr/deck-mail-stop/v1", /^[^\s\u0000-\u001f\u007f-\u009f\u2028\u2029]{3,254}$/u, 254 * 4);
/** Whether a deck mail stop link's token is one Ziffr signed (for the page that asks first). Reveals nothing else. */
export const deckMailStopTokenValid = (token: string): boolean => stopSigner.verify(token) !== null;

/** Stops Deck Mails to the mailbox the token names, from everybody, with no sign-in. False for any other token. */
export async function stopDeckMailsByToken(token: string): Promise<boolean> {
  const key = stopSigner.verify(token);
  if (!key) return false;
  const { error } = await db().from("deck_mail_stops").upsert({ address_hash: mailboxMark(key) }, { onConflict: "address_hash", ignoreDuplicates: true });
  return !error;
}

/** The one place a person sends or declines a prepared Deck Mail, as a path in the app. */
export const deckMailPath = (id: number) => `/actions/deck/${id}`;

/** What a person is shown of a Deck Mail. */
export type DeckMail = {
  id: number;
  status: "open" | "sending" | "sent" | "failed" | "declined" | "expired";
  deck: { id: number; name: string };
  format: DeckMailFormat;
  recipient: string;
  /** Whether the person approved this address, so that a spoken yes to the preparing key is enough. */
  approved: boolean;
  createdAt: string;
  expiresAt: string;
  /** The name of the connection or key that prepared it, or null once it is gone. */
  preparedBy: string | null;
};

/** Makes the file of a Deck Mail from what the sender may see now; the app and the API bring it (the core draws nothing).
 * For a PDF mail `pdf` makes the bytes, and the app only checks there is something to give and names the file. */
export type DeckMailFile = (read: ReadDeck, today: string, pdf: (() => Promise<Uint8Array>) | null) => Promise<{ filename: string; content: Buffer }>;

type Row = {
  id: number; sender_id: string; access_key_id: number | null; deck_id: number; format: DeckMailFormat; recipient_email: string; recipient_key: string;
  status: "open" | "sending" | "sent" | "failed" | "declined"; created_at: string; expires_at: string;
};
const COLUMNS = "id, sender_id, access_key_id, deck_id, format, recipient_email, recipient_key, status, created_at, expires_at";

/** A name people chose, as it may stand in a mail: one line, no address a mail program would link, no quotes of its own. */
const named = (s: string) => mailName(s).replace(/[“”"«»„]/g, "'");

function onlyAPerson(actor: Actor): void {
  if (actor.key || actor.viaKey) throw new Forbidden("This is done by a person in Ziffr, never through a key.");
}

/** What every step asks again, at the moment of use: a role that may still create (never a Guest), a Workspace that may send
 * outside, and not the demo. */
async function assertMaySendDecks(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  if (!can(actor, "create") || !MADE_DECKS_ON) throw new Forbidden();
  await assertNotTrial(actor.workspaceId, "Sending a deck by mail");
  await assertMayLeave(actor.workspaceId, "email");
}

function assertKeySendsDecks(actor: KeyActor): void {
  assertScope(actor, "decks:read");
  assertScope(actor, "decks:send");
}

const mine = async (actor: Pick<Actor, "workspaceId" | "personId">, id: number): Promise<Row | null> => {
  if (!Number.isSafeInteger(id)) return null;
  const { data, error } = await db().from("deck_mails").select(COLUMNS).eq("id", id).eq("workspace_id", actor.workspaceId).eq("sender_id", actor.personId).neq("format", "figures").maybeSingle();
  if (error) throw new Error("The Deck Mail could not be read. Try again in a moment.");
  return data as Row | null;
};

const isApproved = async (actor: Pick<Actor, "workspaceId" | "personId">, address: string): Promise<boolean> => {
  const { count } = await db().from("deck_mail_approvals").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("address", address.toLowerCase());
  return Boolean(count);
};

async function describe(actor: Pick<Actor, "workspaceId" | "personId">, rows: Row[]): Promise<DeckMail[]> {
  if (!rows.length) return [];
  const keys = rows.map((r) => r.access_key_id).filter((k): k is number => k !== null);
  const [seen, key, approvals] = await Promise.all([
    // A deck the person no longer sees keeps no name here.
    visibleDecks(actor.workspaceId, actor.personId),
    keys.length ? db().from("access_keys").select("id, name").eq("workspace_id", actor.workspaceId).in("id", keys).then((r) => r.data ?? []) : [],
    listApprovedAddresses(actor),
  ]);
  const now = new Date().toISOString();
  return rows.map((r): DeckMail => ({
    id: r.id, status: r.status === "open" && r.expires_at <= now ? "expired" : r.status,
    deck: { id: r.deck_id, name: seen.find((d) => d.id === r.deck_id)?.name ?? "A deck" },
    format: r.format, recipient: r.recipient_email, approved: approvals.some((a) => a.address === r.recipient_email),
    createdAt: r.created_at, expiresAt: r.expires_at,
    preparedBy: r.access_key_id === null ? null : (key.find((k) => k.id === r.access_key_id)?.name as string | undefined) ?? null,
  }));
}

/** The person's own Deck Mails that wait for them, oldest first. */
export async function listDeckMails(actor: Actor): Promise<DeckMail[]> {
  onlyAPerson(actor);
  const { data } = await db().from("deck_mails").select(COLUMNS).eq("workspace_id", actor.workspaceId).eq("sender_id", actor.personId).neq("format", "figures").eq("status", "open").gt("expires_at", new Date().toISOString()).order("id");
  return describe(actor, (data ?? []) as Row[]);
}

/** One of the person's own Deck Mails in any state; anybody else's is not found (null). */
export async function getDeckMail(actor: Actor, id: number): Promise<DeckMail | null> {
  onlyAPerson(actor);
  const row = await mine(actor, id);
  return row ? (await describe(actor, [row]))[0] : null;
}

/** The addresses the person approved for a spoken yes, in this Workspace. */
export async function listApprovedAddresses(actor: Pick<Actor, "workspaceId" | "personId">): Promise<{ id: number; address: string; createdAt: string }[]> {
  const { data, error } = await db().from("deck_mail_approvals").select("id, address, created_at").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).order("address");
  if (error) throw new Error("Your approved addresses could not be read. Try again in a moment.");
  return (data ?? []).map((r) => ({ id: r.id as number, address: r.address as string, createdAt: r.created_at as string }));
}

/** Removes one of the person's own approved addresses. There is no way to add one except by sending in Ziffr. */
export async function removeApprovedAddress(actor: Actor, id: number): Promise<void> {
  onlyAPerson(actor);
  refuseInDemo(actor);
  if (!Number.isSafeInteger(id)) throw new Forbidden(NOT_FOUND);
  const { data } = await db().from("deck_mail_approvals").delete().eq("id", id).eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).select("address");
  if (!data?.length) throw new Forbidden(NOT_FOUND);
  await audit(actor, { kind: "deck_mail.address_removed", details: { address: data[0].address as string } });
}

// The sender of mail to people outside and its SES configuration set; refused on a hosted Installation that has no sender yet.
async function deckSender(): Promise<{ from?: string; sesConfigurationSet?: string }> {
  const settings = await settingsInEffectFresh();
  const raw = settings.ZIFFR_DECK_MAIL_FROM?.trim() ?? "";
  const from = isAddress(raw.match(/<([^>]+)>\s*$/)?.[1] ?? raw) && headerSafe(raw) === raw ? raw : undefined;
  if (!from && (hostedByCloud(process.env as Record<string, string | undefined>) || (await installationIsHosted()))) {
    throw new Refused("Mailing decks is not set up on this Ziffr yet. Download the deck and send it yourself.");
  }
  const set = settings.ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET?.trim() ?? "";
  return { ...(from ? { from } : {}), ...(SES_CONFIGURATION_SET.test(set) ? { sesConfigurationSet: set } : {}) };
}

// A Hierarchy cell is shared only through its Hierarchy (spec 0131): no file holding one is mailed, to anyone.
async function assertNoCells(workspaceId: string, read: ReadDeck): Promise<void> {
  const ids = [read.data, ...Object.values(read.kept ?? {}).map((k) => k.data)].flatMap((d) => d.metrics.map((m) => m.id));
  if ((await cellsAmong(workspaceId, ids)).size) throw new Refused("This deck shows a number of a Hierarchy, which is not sent by mail.");
}

/** Whether a key or an assistant wrote the deck since its person last saved it. Fails closed. */
async function writtenByKey(workspaceId: string, deckId: number): Promise<boolean> {
  const { data, error } = await db().from("decks").select("written_by_key").eq("id", deckId).eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw new Error("The deck could not be read. Try again in a moment.");
  return data?.written_by_key !== false;
}

const WRITTEN = "A key or an assistant made or changed this deck, so no key or assistant mails it.";
const pressSend = (mailId: number) => `${WRITTEN} The person checks it and presses Send in Ziffr themselves: ${issuer()}${deckMailPath(mailId)}`;

/** Writes a Deck Mail for a key's creator to send. Nothing is mailed. `deck` is a deck the person may open and Ziffr made. */
export async function prepareDeckMail(actor: KeyActor, input: { deck: unknown; format?: unknown; email: unknown }): Promise<{ id: number; url: string; deck: { id: number; name: string }; format: DeckMailFormat; recipient: string; approved: boolean; expiresAt: string }> {
  assertKeySendsDecks(actor);
  const person = creatorOf(actor);
  await assertMaySendDecks(person);
  const format = input.format;
  if (format !== "powerpoint" && format !== "pdf") throw new Refused(deckPdfAvailable() ? "Ask the person which format, then give format: powerpoint or pdf." : `Ask the person which format, then give format: powerpoint. ${DECK_PDF_NOT_AVAILABLE}`);
  if (format === "pdf" && !deckPdfAvailable()) throw new Refused(`${DECK_PDF_NOT_AVAILABLE} Ask the person whether PowerPoint will do.`);
  // Asked before the lower casing, which turns some other characters into plain ones.
  const given = typeof input.email === "string" ? input.email.trim() : "";
  const email = given.toLowerCase();
  if (!PRINTABLE_ASCII.test(given) || !isAddress(email)) throw new Refused("Enter one valid email address, in plain letters, digits and signs, with no spaces or hidden characters.");
  await deckSender();
  const read = await readDeck(person, Number(input.deck), { forFile: true });
  await assertNoCells(person.workspaceId, read);
  if (await writtenByKey(person.workspaceId, read.deck.id)) throw new Refused(`${WRITTEN} The person opens it in Ziffr, checks it and saves a change, or downloads it there and sends it themselves: ${issuer()}/decks/${read.deck.id}`);
  const expiresAt = new Date(Date.now() + DECK_MAIL_HOURS * 3_600_000).toISOString();
  const { data: made, error } = await db().from("deck_mails").insert({ workspace_id: actor.workspaceId, sender_id: actor.personId, access_key_id: Number(actor.key.id), deck_id: read.deck.id, format, recipient_email: email, recipient_key: mailboxKey(email), expires_at: expiresAt }).select("id").single();
  if (error?.code === "ZFD01") throw new Refused("Ten Deck Mails of yours wait already. Send or decline some in Ziffr first.");
  if (error?.code === "ZFD02") throw new Refused("At most 30 Deck Mails can be prepared in a day. Try again tomorrow.");
  if (error || !made) throw new Error("The Deck Mail could not be prepared.");
  await audit(person, { kind: "deck_mail.prepared", accessKeyId: Number(actor.key.id), object: { type: "deck", id: read.deck.id, name: read.deck.name }, details: { deck_mail_id: made.id, to: email, format } });
  return { id: made.id, url: `${issuer()}${deckMailPath(made.id)}`, deck: { id: read.deck.id, name: read.deck.name }, format, recipient: email, approved: await isApproved(person, email), expiresAt };
}

/** Sends a Deck Mail this same key prepared, to an address its person approved: for a spoken yes. */
export async function sendDeckMailWithKey(actor: KeyActor, id: number, file: DeckMailFile, transport?: MailTransport): Promise<{ sent: true; recipient: string }> {
  assertKeySendsDecks(actor);
  const person = creatorOf(actor);
  await assertMaySendDecks(person);
  const row = await mine(person, id);
  if (!row || row.access_key_id !== Number(actor.key.id)) throw new Forbidden(NOT_FOUND);
  return deliver(person, row, Number(actor.key.id), file, transport);
}

/** The Deck Mail an assistant may ask a yes for (spec 0134, section 6): this key's own waiting mail, to any address, with every
 * check of sending asked, the recipient's included: `leftOut` slides will not be in the file, and where none would be left
 * it is refused. Changes nothing. */
export async function deckMailForYes(actor: KeyActor, id: number): Promise<{ deck: { id: number; name: string }; format: DeckMailFormat; recipient: string; leftOut: number }> {
  assertKeySendsDecks(actor);
  const person = creatorOf(actor);
  await assertMaySendDecks(person);
  const row = await mine(person, id);
  if (!row || row.access_key_id !== Number(actor.key.id)) throw new Forbidden(NOT_FOUND);
  if (row.status !== "open" || Date.parse(row.expires_at) <= Date.now()) throw new Refused(GONE);
  if (await writtenByKey(person.workspaceId, row.deck_id)) throw new Refused(pressSend(row.id));
  if (!(await mailOn())) throw new Refused("Email is not set up on this Ziffr. Download the deck and send it yourself.");
  if (await mailStopped(row.recipient_key)) throw new Refused("Ziffr does not send to this address. Download the deck and send it yourself.");
  await deckSender();
  const read = await readDeck(person, row.deck_id, { forFile: true, mailTo: row.recipient_email });
  if (read.keptFromRecipient && !read.deck.description.slides.length) throw new Refused(NOTHING_FOR_THEM);
  await assertNoCells(person.workspaceId, read);
  return { deck: { id: read.deck.id, name: read.deck.name }, format: row.format, recipient: row.recipient_email, leftOut: read.keptFromRecipient ?? 0 };
}

/** Sends this key's waiting Deck Mail after a confirmed Assistant Proposal, to an address that need not be approved. Only the
 * proposal's release calls it. */
export async function sendDeckMailAfterYes(actor: KeyActor, id: number, file: DeckMailFile, transport?: MailTransport): Promise<{ sent: true; recipient: string }> {
  await deckMailForYes(actor, id);
  const person = creatorOf(actor);
  const row = await mine(person, id);
  if (!row) throw new Forbidden(NOT_FOUND);
  return deliver(person, row, Number(actor.key.id), file, transport, true);
}

/** Every check of mailing figures to an address outside the Workspace (spec 0134, section 6), asked before anything is made. */
export async function assertMayMailFigures(person: Actor, addressKey: string): Promise<void> {
  refuseInDemo(person);
  await assertNotTrial(person.workspaceId, "Sending figures to an address outside");
  await assertMayLeave(person.workspaceId, "email");
  if (!(await mailOn())) throw new Refused("Email is not set up on this Ziffr.");
  if (await mailStopped(addressKey)) throw new Refused("Ziffr does not send to this address.");
  await deckSender();
}

/** Sends a Figures Message to an address outside: fixed words the caller wrote from the figures, the stop link of Deck Mails, and
 * counted in their limits (the row holds no figure). */
export async function mailFiguresOutside(person: Actor, accessKeyId: number, address: string, figures: string, metricIds: number[], transport?: MailTransport): Promise<void> {
  const email = address.toLowerCase();
  const addressKey = mailboxKey(email);
  await assertMayMailFigures(person, addressKey);
  const sender = await deckSender();
  const { data: row, error } = await db().from("deck_mails").insert({ workspace_id: person.workspaceId, sender_id: person.personId, access_key_id: accessKeyId, deck_id: null, format: "figures", recipient_email: email, recipient_key: addressKey, expires_at: new Date(Date.now() + 3_600_000).toISOString() }).select("id").single();
  if (error?.code === "ZFD01") throw new Refused("Ten Deck Mails of yours wait already. Send or decline some in Ziffr first.");
  if (error?.code === "ZFD02") throw new Refused("At most 30 Deck Mails can be prepared in a day. Try again tomorrow.");
  if (error || !row) throw new Error("The Figures Message could not be prepared.");
  const drop = () => db().from("deck_mails").delete().eq("id", row.id).neq("status", "sent");
  const claimed = await db().rpc("claim_deck_mail", { p_id: row.id, p_workspace: person.workspaceId, p_person: person.personId, p_access_key: null, p_per_person: DECK_MAILS_PER_PERSON, p_per_workspace: DECK_MAILS_PER_WORKSPACE, p_per_address: DECK_MAILS_PER_ADDRESS });
  if (claimed.error || claimed.data !== "ok") {
    await drop();
    if (claimed.error) throw new Error("The Figures Message could not be sent. Try again in a moment.");
    throw new Refused(CLAIM_REFUSALS[claimed.data as string] ?? "It could not be sent.");
  }
  try {
    const [who, look] = await Promise.all([profileOf(person), workspaceLook(person.workspaceId)]);
    const token = stopSigner.sign(addressKey);
    const stopUrl = token ? linkTo(`/api/unsubscribe/deck-mails/${token}`) : null;
    const by = { name: named(who.name), email: who.email, did: "sent you figures from" };
    const words = `${named(who.name)} sends you these figures from ${named(look.name)}.\n\n${figures}\n\nReply to this email to answer ${named(who.name)}.`;
    const stop = stopUrl ? { label: "Do not send me figures from Ziffr", url: stopUrl } : undefined;
    const parts = await brandedParts(person.workspaceId, { text: words, stop }, by);
    const text = `${words}\n\n${sentByLine(by, look.name)}${stopUrl ? `\n\nDo not want figures from Ziffr at this address? ${stopUrl}` : ""}`;
    // Recorded before it leaves, without any figure: when it cannot be recorded, it is not sent.
    await auditOrRefuse(person, { kind: "deck_mail.figures_sent", accessKeyId, details: { deck_mail_id: row.id as number, to: email, metrics: metricIds.map(String) } });
    await sendMail({ to: email, subject: `Figures from ${named(who.name)}`, text, ...parts, ...sender, fromName: named(who.name), ...(who.email && isAddress(who.email) ? { replyTo: who.email } : {}), ...(stopUrl ? { unsubscribe: stopUrl } : {}) }, person.workspaceId, transport);
  } catch (e) {
    // The try stays counted, as a Deck Mail that failed does.
    await db().from("deck_mails").update({ status: "failed" }).eq("id", row.id);
    throw e;
  }
  await db().from("deck_mails").update({ status: "sent" }).eq("id", row.id);
}

/** Sends a Deck Mail because the person pressed Send in Ziffr. With `approve`, a spoken yes is enough for that address from
 * then on. */
export async function sendDeckMail(actor: Actor, id: number, opts: { approve?: boolean }, file: DeckMailFile, transport?: MailTransport): Promise<{ sent: true; recipient: string }> {
  onlyAPerson(actor);
  await assertMaySendDecks(actor);
  const row = await mine(actor, id);
  if (!row) throw new Forbidden(NOT_FOUND);
  // An assistant that was disconnected prepared nothing the person should still act on without asking again.
  const { data: key } = row.access_key_id === null ? { data: null } : await db().from("access_keys").select("revoked_at").eq("id", row.access_key_id).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!key || key.revoked_at) throw new Refused("The assistant or program that prepared this is no longer connected. Decline it, and ask again if you still want it.");
  const done = await deliver(actor, row, null, file, transport);
  if (opts.approve === true) {
    const address = row.recipient_email;
    const { error } = await db().from("deck_mail_approvals").upsert({ workspace_id: actor.workspaceId, person_id: actor.personId, address, address_key: row.recipient_key }, { onConflict: "workspace_id,person_id,address", ignoreDuplicates: true });
    if (!error) await audit(actor, { kind: "deck_mail.address_approved", details: { address } });
  }
  return done;
}

/** Declines a waiting Deck Mail of this person whose spoken yes was stopped; the ids come from the stored proposal. */
export async function declineWaitingDeckMail(workspaceId: string, personId: string, id: number): Promise<void> {
  const { error } = await db().from("deck_mails").update({ status: "declined", decided_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", workspaceId).eq("sender_id", personId).eq("status", "open");
  if (error) throw new Error("The waiting Deck Mail could not be declined.");
}

/** Declines a prepared Deck Mail; nothing was sent. */
export async function declineDeckMail(actor: Actor, id: number): Promise<void> {
  onlyAPerson(actor);
  refuseInDemo(actor);
  const row = await mine(actor, id);
  if (!row) throw new Forbidden(NOT_FOUND);
  const { data } = await db().from("deck_mails").update({ status: "declined", decided_at: new Date().toISOString() }).eq("id", row.id).eq("status", "open").gt("expires_at", new Date().toISOString()).select("id");
  if (!data?.length) throw new Refused(GONE);
  await audit(actor, { kind: "deck_mail.declined", object: { type: "deck", id: row.deck_id, name: null }, details: { deck_mail_id: row.id, to: row.recipient_email } });
}

/** Whether this mailbox said it wants no decks, or no invitations, from this Ziffr. */
async function mailStopped(addressKey: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    db().from("deck_mail_stops").select("address_hash", { count: "exact", head: true }).eq("address_hash", mailboxMark(addressKey)),
    db().from("invitation_stops").select("address_key", { count: "exact", head: true }).eq("address_key", addressKey),
  ]);
  // Fails closed: a list that cannot be read sends nothing.
  if (a.error || b.error) throw new Error("The stop list could not be read. Try again in a moment.");
  return Boolean(a.count) || Boolean(b.count);
}

const CLAIM_REFUSALS: Record<string, string> = {
  gone: GONE,
  person_limit: `You have sent ${DECK_MAILS_PER_PERSON} decks by mail in the last 24 hours. Try again later.`,
  workspace_limit: `This Workspace has sent ${DECK_MAILS_PER_WORKSPACE} decks by mail in the last 24 hours. Try again later.`,
  address_limit: "That address was sent several decks today. Try again tomorrow.",
};

async function deliver(person: Actor, row: Row, accessKeyId: number | null, file: DeckMailFile, transport?: MailTransport, /** A confirmed Assistant Proposal (spec 0134) stands in for the Approved Address; it approves nothing. */ afterYes = false): Promise<{ sent: true; recipient: string }> {
  if (!(await mailOn())) throw new Refused("Email is not set up on this Ziffr. Download the deck and send it yourself.");
  if (row.status !== "open") throw new Refused(GONE);
  if (accessKeyId !== null && (await writtenByKey(person.workspaceId, row.deck_id))) throw new Refused(pressSend(row.id));
  if (accessKeyId !== null && !afterYes && !(await isApproved(person, row.recipient_email))) throw new Refused(notApproved(row.id));
  if (await mailStopped(row.recipient_key)) throw new Refused("Ziffr does not send to this address. Download the deck and send it yourself.");
  // Asked before the try is spent: a mail that cannot go yet stays to be sent. The format is the one confirmed; no other is sent.
  if (row.format === "pdf" && !deckPdfAvailable()) throw new Refused(`${DECK_PDF_NOT_AVAILABLE} Nothing was sent. Decline this mail, and ask for PowerPoint if that will do.`);
  const sender = await deckSender();
  // Read for this person, now: a deck they may no longer open, or a slide with a Metric they no longer see, stays behind.
  // So does a slide with a closed Total the address may not be given.
  const read = await readDeck(person, row.deck_id, { forFile: true, mailTo: row.recipient_email });
  if (read.keptFromRecipient && !read.deck.description.slides.length) throw new Refused(NOTHING_FOR_THEM);
  await assertNoCells(person.workspaceId, read);
  const today = await workspaceToday(person.workspaceId);
  const { data: claimed, error } = await db().rpc("claim_deck_mail", { p_id: row.id, p_workspace: person.workspaceId, p_person: person.personId, p_access_key: afterYes ? null : accessKeyId, p_per_person: DECK_MAILS_PER_PERSON, p_per_workspace: DECK_MAILS_PER_WORKSPACE, p_per_address: DECK_MAILS_PER_ADDRESS });
  if (error) throw new Error("The Deck Mail could not be sent. Try again in a moment.");
  if (claimed === "not_approved") throw new Refused(notApproved(row.id));
  if (claimed !== "ok") throw new Refused(CLAIM_REFUSALS[claimed as string] ?? GONE);

  const object = { type: "deck" as const, id: read.deck.id, name: read.deck.name };
  const details = { deck_mail_id: row.id, to: row.recipient_email, how: accessKeyId === null ? "send_pressed" : "spoken_yes", format: row.format };
  let made: { filename: string; content: Buffer };
  let mail: Parameters<typeof sendMail>[0];
  let name: string;
  try {
    const pdf = row.format === "pdf" ? async () => (await deckPdf(person, row.deck_id, { maxBytes: DECK_MAIL_FILE_MAX_BYTES, forMail: { id: row.id, to: row.recipient_email } })).bytes : null;
    made = await file(read, today, pdf);
    if (made.content.byteLength > DECK_MAIL_FILE_MAX_BYTES) throw new Refused(`This deck's ${FILE_KIND[row.format].word} file is too large to mail. Download it in Ziffr and send it yourself.`);
    ({ mail, name } = await theMail(person, row, read, made));
    // Asked again: the deck may have been changed through a key while the file was made.
    if (accessKeyId !== null && (await writtenByKey(person.workspaceId, row.deck_id))) throw new Refused(pressSend(row.id));
  } catch (e) {
    if (e instanceof DeckPdfBusy) {
      // Nothing was built, so the mail waits again and no try is counted.
      await reopen(row.id);
      throw new DeckPdfBusy(`${e.message} Nothing was sent, and the mail still waits.`);
    }
    if (e instanceof DeckPdfFailed && (await pdfMayBeTriedAgain(row.id))) {
      await audit(person, { kind: "deck_mail.failed", accessKeyId, object, details });
      throw new DeckPdfFailed(`${e.message} Nothing was sent, and the mail still waits.`);
    }
    // The try is spent and stays counted: a mail that went back to open would let one caller build files without end.
    await db().from("deck_mails").update({ status: "failed" }).eq("id", row.id).eq("status", "sending");
    await audit(person, { kind: "deck_mail.failed", accessKeyId, object, details });
    throw e;
  }
  try {
    // Recorded before it leaves: when it cannot be recorded, it is not sent.
    await auditOrRefuse(person, { kind: "deck_mail.sent", accessKeyId, object, details });
  } catch (e) {
    // Nothing was handed to the mail server: the mail stays to be sent.
    await reopen(row.id);
    throw e;
  }
  try {
    await sendMail({ ...mail, ...sender }, person.workspaceId, transport);
  } catch {
    // It may or may not have left, so it is never tried again by itself.
    await db().from("deck_mails").update({ status: "failed" }).eq("id", row.id);
    await audit(person, { kind: "deck_mail.failed", accessKeyId, object, details });
    throw new Refused("The mail could not be handed over, and may not arrive. Prepare it again to try once more.");
  }
  await db().from("deck_mails").update({ status: "sent" }).eq("id", row.id);
  await tellSender(person, name, read.deck.name, made.filename, row.recipient_email, accessKeyId, transport, afterYes, read.keptFromRecipient);
  return { sent: true, recipient: row.recipient_email };
}

const reopen = async (id: number, more: { pdf_tries?: number } = {}) => {
  await db().from("deck_mails").update({ status: "open", decided_at: null, ...more }).eq("id", id).eq("status", "sending");
};

/** Counts a failed PDF build of a mail this caller holds, and lets it wait again while it has a try left. */
async function pdfMayBeTriedAgain(id: number): Promise<boolean> {
  // Read now: while this caller holds the mail as "sending", nobody else counts on it.
  const { data, error } = await db().from("deck_mails").select("pdf_tries").eq("id", id).single();
  const tries = ((data?.pdf_tries as number | undefined) ?? DECK_MAIL_PDF_TRIES) + 1;
  if (error || tries >= DECK_MAIL_PDF_TRIES) return false;
  await reopen(id, { pdf_tries: tries });
  return true;
}

const notApproved = (id: number) => `That address is not approved for a spoken yes. The person sends it in Ziffr: ${issuer()}${deckMailPath(id)}`;

async function profileOf(person: Actor): Promise<{ name: string; email: string | null }> {
  const { data } = await db().from("profiles").select("id, name, email").eq("id", person.personId).maybeSingle();
  const name = (await openNames(person.workspaceId, data ? [data] : []))[0]?.name as string | undefined;
  return { name: name ?? "Someone", email: (data as { email?: string | null } | null)?.email ?? null };
}

async function theMail(person: Actor, row: Row, read: ReadDeck, made: { filename: string; content: Buffer }): Promise<{ mail: Parameters<typeof sendMail>[0]; name: string }> {
  const who = await profileOf(person);
  const look = await workspaceLook(person.workspaceId);
  const token = stopSigner.sign(row.recipient_key);
  const stopUrl = token ? linkTo(`/api/unsubscribe/deck-mails/${token}`) : null;
  const by = { name: named(who.name), email: who.email, did: "sent you a deck from" };
  const words = `${named(who.name)} sends you the deck “${named(read.deck.name)}” from ${named(look.name)}.\nIt is attached as a ${FILE_KIND[row.format].word} file.\n\nReply to this email to answer ${named(who.name)}.`;
  const stop = stopUrl ? { label: "Do not send me decks from Ziffr", url: stopUrl } : undefined;
  const parts = await brandedParts(person.workspaceId, { text: words, stop }, by);
  const text = `${words}\n\n${sentByLine(by, look.name)}${stopUrl ? `\n\nDo not want decks from Ziffr at this address? ${stopUrl}` : ""}`;
  return {
    name: who.name,
    mail: {
      to: row.recipient_email,
      subject: `A deck from ${named(who.name)}`,
      text, ...parts,
      // The sender line names the person, not the Workspace: the reader outside Ziffr knows them ("<name> via Ziffr").
      fromName: named(who.name),
      ...(who.email && isAddress(who.email) ? { replyTo: who.email } : {}),
      ...(stopUrl ? { unsubscribe: stopUrl } : {}),
      files: [{ filename: made.filename, content: made.content, contentType: FILE_KIND[row.format].type }],
    },
  };
}

/** The mail the person gets after every send: what went to whom. A failure to tell never undoes the send. */
async function tellSender(person: Actor, name: string, deck: string, filename: string, to: string, accessKeyId: number | null, transport?: MailTransport, afterYes = false, keptBack = 0): Promise<void> {
  try {
    const { email } = await profileOf(person);
    if (!email) return;
    const how = accessKeyId === null ? "You pressed Send in Ziffr." : afterYes ? "Your assistant sent it after your spoken yes. The address is not an Approved Address." : "Your assistant or program sent it after your yes, because you approved this address.";
    const action = afterYes ? { label: "See it in Ziffr", url: linkTo(ASSISTANT_ACTIONS_PATH) } : { label: "Your approved addresses", url: linkTo("/settings/assistants#deck-addresses") };
    const notMe = afterYes ? "If this was not you, open Ziffr and press “This was not me”." : "If this was not you, remove that key or assistant and the approved address in Ziffr.";
    const less = keptBack ? `\nLeft out: ${keptBack === 1 ? "1 slide" : `${keptBack} slides`} with a Total this address may not see.` : "";
    const text = `Ziffr sent the deck “${named(deck)}” for you.\n\nTo: ${to}\nFile: ${headerSafe(filename)}${less}\n${how}\n\n${notMe}\n\n${action.label}: ${action.url}`;
    await sendMail({ to: email, subject: "A deck was sent for you", text, action, ...(await brandedParts(person.workspaceId, { text, action })) }, person.workspaceId, transport);
  } catch {
    console.error("The notice about a sent Deck Mail could not be mailed to its sender.");
  }
}
