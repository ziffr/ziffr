// Figures by spoken yes (spec 0134, section 6, ticket #3602; GLOSSARY: Figures Message, Assistant Proposal, Deck Mail). A
// Figures Message holds up to 10 Metrics, one period each, in Ziffr's fixed words; its values are read when it leaves.
// Security: inside the Workspace the recipient must see every Metric; outside, the person must own every one, it waits 5
// minutes, carries the stop link of Deck Mails and counts in their limits. Never a value waiting for Approval. The values
// stand in the read-back and the message only: never in what is stored, fingerprinted, noticed or audited.
import { asOfDay } from "./provisional-words";
import { visibleMetricIds } from "./access";
import { assertMayActAfterYes } from "./after-a-yes";
import { creatorOf, Forbidden, Refused, type KeyActor } from "./actor";
import { listObservations } from "./api";
import { db } from "./db";
import { assertMayMailFigures, deckMailForYes, declineWaitingDeckMail, mailFiguresOutside, sendDeckMailAfterYes, type DeckMailFile } from "./deck-mails";
import { deliverFigures, linkTo } from "./deliveries";
import { refuseInDemo } from "./demo";
import { assertOutsidersMayReceive } from "./derived-offered";
import { yearStartOf } from "./fiscal-year";
import { formatValue } from "./format";
import { isAddress, mailboxKey, type MailTransport } from "./mail";
import { unlinked } from "./mail-links";
import { periodLabel, periodStart } from "./periods";
import { isPracticeOrShowcase } from "./practice";
import { scaleOf, stepLabel } from "./rating-scale";
import { isSealed } from "./workspace-keys";
import { restsOfMessage } from "./total-parts";
import { mayReadMessage, type Rests } from "./total-views";
import { restsOnTotal } from "./totals";
import { getMetrics, getOrdinaryMetrics } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";
import { proposeChange, refuse, type AssistantProposal, type AssistantProposalHandler } from "./assistant-proposals";
import { quoted } from "./assistant-invitation";

/** The most Metrics one Figures Message may hold. */
export const FIGURES_MAX = 10;

/** What a Figures Message proposal stores, checked: ids and a day, never names or values. */
export type FiguresArgs = { metrics: number[]; period: string | null; to: { person: string } | { email: string } };

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const PERSON_ID = /^[A-Za-z0-9_-]{1,64}$/;
const PRINTABLE = /^[\x21-\x7e]+$/;

/** What a Connection sent, held to the one shape this takes (untrusted); null when it is not. */
function parseArgs(input: unknown): FiguresArgs | null {
  const o = input as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || Object.keys(o).some((k) => !["metrics", "period", "to"].includes(k))) return null;
  const { metrics } = o;
  const period = o.period ?? null;
  const to = o.to as Record<string, unknown> | null;
  if (!Array.isArray(metrics) || !metrics.length || metrics.length > FIGURES_MAX || metrics.some((id) => !Number.isSafeInteger(id) || id < 1)) return null;
  if (period !== null && (typeof period !== "string" || !isDay(period))) return null;
  if (!to || typeof to !== "object" || Object.keys(to).length !== 1) return null;
  const ids = [...new Set(metrics as number[])];
  if (typeof to.person === "string" && PERSON_ID.test(to.person)) return { metrics: ids, period, to: { person: to.person } };
  const email = typeof to.email === "string" ? to.email.trim().toLowerCase() : "";
  return email && email.length <= 254 ? { metrics: ids, period, to: { email } } : null;
}

type Line = { id: number; name: string; words: string; slug: string };
type To = { person: string; name: string; email: string } | { email: string };

// A unit or a Rating's label is a person's words: no control characters, and never a link.
const clean = (words: string) => unlinked(words.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " "));

/** Every check of a Figures Message and the figures as they are now: what the read-back says and what leaves. */
async function prepare(actor: KeyActor, input: unknown): Promise<{ args: FiguresArgs; to: To; lines: Line[]; rests: Rests }> {
  const args = parseArgs(input);
  if (!args) throw refuse("invalid", `Give at most ${FIGURES_MAX} Metrics by id, optionally a day (YYYY-MM-DD) in the period, and one recipient: a person by id or an email address.`);
  await assertMayActAfterYes(actor, "figures:send");
  const person = creatorOf(actor);
  const ws = person.workspaceId;
  refuseInDemo(person);
  if (await isPracticeOrShowcase(ws)) throw refuse("failed", "Figures are never sent from a Nordwind or Showcase Workspace.");
  const found = new Map((await getOrdinaryMetrics(ws, { ids: args.metrics })).map((m) => [m.id, m]));
  const mayRead = await visibleMetricIds(ws, person.personId, [...found.values()]);
  const metrics = args.metrics.map((id) => {
    const m = found.get(id);
    if (!m || !mayRead.has(id)) throw new Forbidden();
    if (!m.name || isSealed(m.name)) throw refuse("failed", "The name of one of these could not be read, so it cannot be read back to you.");
    return m;
  });
  let to: To;
  // Who a closed Total is judged by: inside, what the recipient sees; outside, only the Metrics in this message.
  const all = metrics.some(restsOnTotal) ? await getMetrics(ws) : [];
  let sees = (id: number) => args.metrics.includes(id);
  if ("person" in args.to) {
    const id = args.to.person;
    const [{ data: member }, { data: profile }] = await Promise.all([
      db().from("memberships").select("user_id").eq("workspace_id", ws).eq("user_id", id).maybeSingle(),
      db().from("profiles").select("name, email").eq("id", id).maybeSingle(),
    ]);
    if (!member || !profile) throw new Forbidden();
    // The sight of the recipient, not the sender's: nothing leaves that they may not see, and Ziffr never shares by itself.
    const theirs = await visibleMetricIds(ws, id, [...found.values()]);
    const hidden = metrics.filter((m) => !theirs.has(m.id));
    if (hidden.length) throw refuse("failed", `They may not see ${hidden.map((m) => quoted(m.name)).join(", ")}. Ask whether to share ${hidden.length === 1 ? "it" : "them"} first, or leave ${hidden.length === 1 ? "it" : "them"} out.`);
    if (all.length) {
      const sight = await visibleMetricIds(ws, id, all);
      sees = (metricId) => sight.has(metricId);
    }
    to = { person: id, name: (profile.name as string) ?? "", email: (profile.email as string) ?? "" };
  } else {
    const { email } = args.to;
    await assertMayActAfterYes(actor, "addresses:new");
    // Letters that only look like others could not be told apart when read aloud.
    if (!PRINTABLE.test(email) || !isAddress(email)) throw refuse("address", "That address cannot be checked by ear. Send the figures from Ziffr.");
    const { data: known } = await db().from("profiles").select("id").eq("email", email);
    if (known?.length) {
      const { data: member } = await db().from("memberships").select("user_id").eq("workspace_id", ws).in("user_id", known.map((k) => k.id as string)).limit(1);
      if (member?.length) throw refuse("member", "That address belongs to someone in this Workspace. Name them as a person instead.");
    }
    const { data: invited } = await db().from("invitations").select("id").eq("workspace_id", ws).eq("email", email).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).limit(1);
    if (invited?.length) throw refuse("member", "That person was invited and has not joined yet. Send the figures once they have.");
    if (metrics.some((m) => m.owner_id !== person.personId)) throw refuse("failed", "Only figures of Metrics you own can be sent to an address outside this Workspace.");
    // An Offered Metric's figures, or what is computed from them, never reach an outsider.
    await assertOutsidersMayReceive(ws, args.metrics, person.personId);
    await assertMayMailFigures(person, mailboxKey(email));
    to = { email };
  }
  const [yearStart, style] = await Promise.all([yearStartOf(ws), numberStyleOf(ws)]);
  const lines: Line[] = [];
  const rests: Rests = {};
  for (const m of metrics) {
    const at = args.period ? periodStart(args.period, m.period, yearStart) : null;
    // The last actual value: never a forecast, never one waiting for Approval.
    let last: { period: string; value: number; so_far?: true; provisional?: true; asOf?: string } | null = null;
    let after: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof listObservations>> = await listObservations(actor, m.slug, { from: at, to: at, after, limit: 1000, provisional: true });
      for (const o of page.items) if (!o.forecast && o.state !== "awaiting_approval" && typeof o.value === "number") last = { period: o.period, value: o.value, ...(o.so_far ? { so_far: true as const } : {}), ...(o.provisional ? { provisional: true as const, asOf: o.asOf } : {}) };
      after = page.next;
    } while (after);
    if (!last) throw refuse("failed", `${quoted(m.name)} has no value that can be sent${at ? ` for ${periodLabel(at, m.period, yearStart)}` : ""}. A value waiting for Approval is never sent.`);
    const kept = await restsOfMessage(ws, all, m, [last.period]);
    if (!mayReadMessage(all, m, kept, sees)) throw refuse("failed", `${quoted(m.name)} rests on a closed Total: it goes only ${"person" in to ? "to someone who may see everything it adds up" : "together with everything it adds up"}. Leave it out.`);
    Object.assign(rests, kept);
    const scale = m.kind === "rating" ? scaleOf(m.scale) : null;
    const shown = scale ? clean(stepLabel(scale, last.value)) : formatValue({ ...m, unit: clean(m.unit ?? "") }, last.value, style);
    lines.push({ id: m.id, name: m.name, slug: m.slug, words: `${quoted(m.name)}: ${shown} (${periodLabel(last.period, m.period, yearStart)}${last.provisional ? `, provisional, as of ${asOfDay(last.asOf!)}` : last.so_far ? ", so far" : ""})` });
  }
  return { args, to, lines, rests };
}

// Each figure with the link to its Metric.
const written = (lines: Line[]) => lines.map((l) => `${l.words}\n${linkTo(`/metrics/${l.slug}`)}`).join("\n");

/** `propose_figures` and its confirm. */
export const figuresHandler: AssistantProposalHandler<FiguresArgs, { sent: true }> = {
  kind: "figures_message",
  /** What goes to an outside address waits, so it can be stopped. */
  holdMinutes: (stored) => ("email" in stored.to ? 5 : 0),
  /** Every check, and the figures as they are now to read back. */
  async check(actor, input) {
    const { args, to, lines } = await prepare(actor, input);
    const who = "person" in to ? `${quoted(to.name)} (${to.email})` : to.email;
    const when = "person" in to ? "It goes to them now, the way they chose to get messages." : "It leaves 5 minutes after your yes, with a link to stop such emails; until then you can stop it.";
    const readBack = `Send ${who} these figures: ${lines.map((l) => l.words).join("; ")}. ${when} They are read again when the message leaves, so a later change would be sent.`;
    // Fingerprinted: who and which Metrics by name, never a value.
    return { readBack, facts: { to, period: args.period, metrics: lines.map((l) => ({ id: l.id, name: l.name })) } };
  },
  /** Reads the figures again and sends them. */
  async run(actor, stored, made) {
    const { to, lines, rests } = await prepare(actor, stored);
    const person = creatorOf(actor);
    const result = { sent: true } as const;
    if ("person" in to) {
      const { data: me } = await db().from("profiles").select("name").eq("id", person.personId).maybeSingle();
      const from = quoted((me?.name as string) ?? "");
      await deliverFigures(person.workspaceId, { recipientId: to.person, senderId: person.personId, subject: `Figures from ${from}`, text: `${from} sends you these figures.\n${written(lines)}`, metricIds: lines.map((l) => l.id), totalRests: Object.keys(rests).length ? rests : null });
    } else {
      await mailFiguresOutside(person, Number(actor.key.id), to.email, written(lines), lines.map((l) => l.id));
    }
    await made?.(result);
    return result;
  },
  /** What it counts against the day's limits. */
  uses(stored) {
    return "email" in parseArgs(stored)!.to ? { figures: 1, outside_figures: 1, new_addresses: 1 } : { figures: 1 };
  },
  /** The words of the email to the person and to Owners: which Metrics and to whom, never a figure. */
  notice(_args, facts) {
    const f = facts as { to: To; metrics: { name: string }[] };
    const names = f.metrics.map((m) => quoted(m.name)).join(", ");
    if ("person" in f.to) return { what: `figures of ${names} to ${quoted(f.to.name)}.` };
    return { what: `figures of ${names} to ${f.to.email}. They leave after 5 minutes.`, owners: `figures of ${f.metrics.length} ${f.metrics.length === 1 ? "Metric" : "Metrics"} to ${f.to.email}. They leave after 5 minutes.` };
  },
};

/** `propose_figures`: checked and read back, nothing sent. */
export const proposeFigures = (actor: KeyActor, input: unknown): Promise<AssistantProposal> => proposeChange(actor, figuresHandler, input as FiguresArgs);

/** What a Deck Mail proposal stores: the waiting mail's id. */
export type DeckMailYesArgs = { deckMail: number };

const deckMailId = (input: unknown): number | null => {
  const o = input as Record<string, unknown> | null;
  return o && typeof o === "object" && Object.keys(o).length === 1 && Number.isSafeInteger(o.deckMail) && (o.deckMail as number) > 0 ? (o.deckMail as number) : null;
};

/** A Deck Mail to an address that is not an Approved Address, by spoken yes: needs `addresses:new`, waits 5 minutes and never
 * approves the address. `file` makes the deck's file when it leaves (the app brings it). */
export function deckMailHandler(file?: DeckMailFile, transport?: MailTransport): AssistantProposalHandler<DeckMailYesArgs, { sent: true }> {
  return {
    kind: "deck_mail",
    holdMinutes: 5,
    /** Every check of sending this waiting mail. */
    async check(actor, input) {
      const id = deckMailId(input);
      if (!id) throw refuse("invalid", "Give the id of a waiting Deck Mail.");
      await assertMayActAfterYes(actor, "addresses:new");
      const mail = await deckMailForYes(actor, id);
      if (!PRINTABLE.test(mail.recipient)) throw refuse("address", "That address has letters that cannot be checked by ear. Send it from Ziffr.");
      const format = mail.format === "pdf" ? "PDF" : "PowerPoint";
      // Said before the yes: what the recipient will not get.
      const less = mail.leftOut ? ` ${mail.leftOut === 1 ? "1 slide" : `${mail.leftOut} slides`} with a Total this address may not see will be left out.` : "";
      return {
        readBack: `Email the deck ${quoted(mail.deck.name)} as a ${format} file to ${mail.recipient}. It leaves 5 minutes after your yes; until then you can stop it. The address does not become an Approved Address.${less}`,
        facts: { deckMail: id, deck: mail.deck, format: mail.format, recipient: mail.recipient, leftOut: mail.leftOut },
      };
    },
    /** Stopped while held: the waiting mail is declined, so it is not left to be sent. */
    async drop(by, stored) {
      const id = deckMailId(stored);
      if (id && by.workspaceId) await declineWaitingDeckMail(by.workspaceId, by.personId, id);
    },
    /** Sends the waiting mail. */
    async run(actor, stored, made) {
      if (!file) throw new Refused("The file of this deck could not be made.");
      await sendDeckMailAfterYes(actor, deckMailId(stored)!, file, transport);
      await made?.({ sent: true });
      return { sent: true };
    },
    /** A new address counts against the day. */
    uses: () => ({ new_addresses: 1 }),
    /** The words of the email to the person. */
    notice(_args, facts) {
      const f = facts as { deck: { name: string }; recipient: string };
      return { what: `the deck ${quoted(f.deck.name)} to ${f.recipient}. It leaves after 5 minutes.`, owners: `a deck to ${f.recipient}. It leaves after 5 minutes.` };
    },
  };
}

/** Asks a yes for a waiting Deck Mail: checked and read back, nothing sent. */
export const proposeDeckMail = (actor: KeyActor, input: unknown): Promise<AssistantProposal> => proposeChange(actor, deckMailHandler(), input as DeckMailYesArgs);
