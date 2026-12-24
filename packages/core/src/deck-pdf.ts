// A deck Ziffr makes, as a PDF made on the server (GLOSSARY: Deck, Print Pass; ticket #2732, ADR 0022). The optional PDF
// service (docker/pdf-render.mjs) has no database access: it is given a deck id and a Print Pass, opens Ziffr's print page
// with it and sends the file back. Visibility: the deck is read as the person here, before anything is asked of the
// service, and read again when the page is opened with the pass, so the file holds what that person may see at that moment.
import { createHash, randomBytes } from "node:crypto";
import { track } from "./analytics";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor, type WorkspaceRoleName } from "./actor";
import { auditOrRefuse } from "./audit-log";
import { db } from "./db";
import { admitPaced, type Pace } from "./form-pace";
import { readDeck, type ReadDeck } from "./deck-read";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialEnded } from "./trials";
import { personBlockedIn } from "./user-block";
import { workspaceToday } from "./workspace-clock";
import { refuseWayOutInShowcaseOnly, showcaseOnly } from "./showcase-switch";

/** What is answered where no PDF service is set up. */
export const DECK_PDF_NOT_AVAILABLE = "PDF is not available on this Ziffr.";
/** The largest PDF handed over, in bytes. */
export const DECK_PDF_MAX_BYTES = 10 * 1024 * 1024;
/** How long the app waits for the service, a little longer than the service's own limit. */
const WAIT_MS = 60_000;

/** How many PDF files one person and one Workspace may begin in a minute; each has one under way at a time. */
export const DECK_PDFS_PER_MINUTE = { person: 3, workspace: 6 };
/** Seconds to wait while one is still being made. */
const BUSY_RETRY_SECONDS = 30;
// In memory, per server process, as the web form's pace is: it protects the one PDF service from a script.
const paces = new Map<string, Pace>();

/** The shape of a pass: 256 random bits as base64url. */
const PASS = /^[A-Za-z0-9_-]{43}$/;
const hashOf = (pass: string) => createHash("sha256").update(pass).digest("hex");

/** The service is busy, so nothing was built: the same request may be made again. */
export class DeckPdfBusy extends Refused {}
/** The service was asked and gave no usable file. */
export class DeckPdfFailed extends Refused {}

/** The PDF service this Installation is set up with, or null: an address and a shared secret of at least 32 characters. */
function service(): { url: string; secret: string } | null {
  const url = process.env.ZIFFR_PDF_RENDER_URL?.trim().replace(/\/+$/, "");
  const secret = process.env.ZIFFR_PDF_SECRET?.trim();
  // A Showcase-only Installation calls nothing, so it has no PDF service either.
  if (showcaseOnly()) return null;
  return url && secret && secret.length >= 32 ? { url, secret } : null;
}

/** Whether this Installation can make PDF files on the server. */
export const deckPdfAvailable = (): boolean => service() !== null;

/** A made PDF: its bytes, the deck's name, and what a file leaves out (spec 0100 decision 9). */
export type DeckPdf = { bytes: Uint8Array; name: string; leftOut: ReadDeck["leftOut"] };

/** Makes a deck's PDF for a person, or for an Access Key of theirs with the right to read decks. Refuses in plain words
 * where no service is set up, and as readDeck does for a deck they may not see. Recorded in the Audit Log before the file
 * is handed back: when it cannot be recorded, it is not. `forMail` names the Deck Mail the file is for: that record is left
 * to the mail, which writes its own before the file leaves, and the file holds only what its address may be given. */
export async function deckPdf(actor: Actor | KeyActor, id: number, opts: { maxBytes?: number; forMail?: { id: number; to: string } } = {}): Promise<DeckPdf> {
  assertScope(actor, "decks:read");
  const configured = service();
  if (!configured || actor.workspaceId === DEMO_WORKSPACE_ID) throw new Refused(DECK_PDF_NOT_AVAILABLE);
  const person: Actor = actor.key ? creatorOf(actor) : actor;
  const read = await readDeck(person, id, { forFile: true, mailTo: opts.forMail?.to });

  const pace = admitPaced(paces, [
    { key: `person:${person.personId}`, atOnce: 1, perMinute: DECK_PDFS_PER_MINUTE.person, busyRetry: BUSY_RETRY_SECONDS },
    { key: `workspace:${person.workspaceId}`, atOnce: 1, perMinute: DECK_PDFS_PER_MINUTE.workspace, busyRetry: BUSY_RETRY_SECONDS },
  ], Date.now());
  if (!pace.ok) throw new DeckPdfBusy(pace.message);
  let bytes: Uint8Array;
  try {
    bytes = await passAndRender(configured, person, id, opts.forMail?.id);
  } finally {
    pace.done();
  }

  if (opts.maxBytes !== undefined && bytes.byteLength > opts.maxBytes) throw new Refused("This deck's PDF is too large to hand over here. Split the deck, or print it in Ziffr.");
  if (opts.forMail) return { bytes, name: read.deck.name, leftOut: read.leftOut };
  await auditOrRefuse(person, { kind: "export.deck", object: { type: "deck", id, name: read.deck.name }, details: { format: "pdf" }, ...(actor.key ? { accessKeyId: Number(actor.key.id) } : {}) });
  track(person, "deck_exported", { format: "pdf" });
  return { bytes, name: read.deck.name, leftOut: read.leftOut };
}

/** Writes a pass for this person and deck, asks the service for the file and takes the pass away again. */
async function passAndRender(configured: { url: string; secret: string }, person: Actor, id: number, deckMailId?: number): Promise<Uint8Array> {
  const pass = randomBytes(32).toString("base64url");
  await db().from("deck_print_passes").delete().lt("expires_at", new Date(Date.now() - 60_000).toISOString());
  const { error } = await db().from("deck_print_passes").insert({ token_hash: hashOf(pass), workspace_id: person.workspaceId, person_id: person.personId, deck_id: id, via_key: Boolean(person.viaKey), deck_mail_id: deckMailId ?? null });
  if (error) throw new Error("The PDF could not be prepared. Try again in a moment.");
  try {
    return await render(configured, id, pass);
  } finally {
    // A pass the service did not use ends with the request that made it.
    await db().from("deck_print_passes").delete().eq("token_hash", hashOf(pass));
  }
}

/** Asks the service for the file. Only the deck id and the pass are sent: never an address for it to open. */
async function render({ url, secret }: { url: string; secret: string }, deckId: number, pass: string): Promise<Uint8Array> {
  const failed = () => new DeckPdfFailed("The PDF could not be made. Try again in a moment.");
  let res: Response;
  refuseWayOutInShowcaseOnly();
  try {
    res = await fetch(`${url}/render`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(WAIT_MS),
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ deckId, pass }),
    });
    if (res.status === 429) throw new DeckPdfBusy("Ziffr is making another PDF. Try again in a minute.");
    if (!res.ok || !res.body) throw failed();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      // Leaving the loop cancels the rest of the answer.
      if (size > DECK_PDF_MAX_BYTES) throw new Refused("This deck's PDF is too large. Split the deck, or print it in Ziffr.");
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw failed();
    return bytes;
  } catch (err) {
    if (err instanceof Refused) throw err;
    throw failed();
  }
}

/** Takes a Print Pass for one deck and reads that deck as its person: what the print page shows, or null. A pass works
 * once. Everything is checked again here (membership, a closed or paused Workspace, a blocked person, the right to see the
 * deck), and nothing but this one deck's drawing comes of it. */
export async function takeDeckPrintPass(pass: unknown, deckId: unknown): Promise<{ read: ReadDeck; today: string } | null> {
  if (typeof pass !== "string" || !PASS.test(pass) || !Number.isSafeInteger(deckId) || (deckId as number) <= 0) return null;
  // Asked before the pass is taken away: which Deck Mail it is for, so the page is cut for that mail's address.
  const forMail = await db().from("deck_print_passes").select("deck_mail_id").eq("token_hash", hashOf(pass)).maybeSingle();
  if (forMail.error || !forMail.data) return null;
  const { data } = await db().rpc("take_deck_print_pass", { p_hash: hashOf(pass), p_deck: deckId });
  const row = (data as { workspace_id: string; person_id: string; via_key: boolean }[] | null)?.[0];
  if (!row || row.workspace_id === DEMO_WORKSPACE_ID) return null;
  const actor = await stillMember(row.person_id, row.workspace_id);
  if (!actor) return null;
  let mailTo: string | undefined;
  const mailId = forMail.data?.deck_mail_id as number | null | undefined;
  if (mailId) {
    const mail = await db().from("deck_mails").select("recipient_email").eq("id", mailId).eq("workspace_id", row.workspace_id).eq("deck_id", deckId as number).maybeSingle();
    if (mail.error || !mail.data) return null;
    mailTo = mail.data.recipient_email as string;
  }
  try {
    const read = await readDeck(row.via_key ? { ...actor, viaKey: true } : actor, deckId as number, { forFile: true, mailTo });
    return { read, today: await workspaceToday(row.workspace_id) };
  } catch (err) {
    if (err instanceof Forbidden || err instanceof Refused) return null;
    throw err;
  }
}

/** The person as a member of that Workspace now, as a signed-in page would find them; fails closed. */
async function stillMember(personId: string, workspaceId: string): Promise<Actor | null> {
  const { data: m } = await db().from("memberships").select("role, workspaces!inner(organisation_id, importing_at, closed_by_admin_at)")
    .eq("user_id", personId).eq("workspace_id", workspaceId).maybeSingle();
  if (!m) return null;
  const w = m.workspaces as unknown as { organisation_id: string; importing_at: string | null; closed_by_admin_at: string | null };
  if (w.importing_at || w.closed_by_admin_at) return null;
  const { data: paused, error } = await db().rpc("organisation_blocks_of", { p_person: personId });
  if (error || ((paused ?? []) as { organisation_id: string }[]).some((o) => o.organisation_id === w.organisation_id)) return null;
  if (await trialEnded(workspaceId) || await personBlockedIn(personId, workspaceId)) return null;
  return { personId, workspaceId, role: m.role as WorkspaceRoleName };
}
