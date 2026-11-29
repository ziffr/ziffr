// Publishing a Pack Draft from Ziffr (spec 0073, ticket 9; GLOSSARY: Pack Draft, Hand-over, Status Key). Ziffr prepares
// the file, the creator's browser hands it to the Marketplace's own window, and the window answers with a Status Key.
// Visibility: every operation is the draft's creator's alone, and refused in the demo and in a Practice Workspace
// (publishing is a way out of it), and while the Marketplace connection is off. What leaves: the prepared file, this
// Installation's address and a nonce, by the person's own browser; afterwards this server sends the Status Key, and
// nothing else, to the Marketplace's status address. A Status Key comes in once and never goes back to a browser. The
// Marketplace's answers are untrusted: held to the contract and to the file that was handed over, and display only.
import { checkHandOverStatus, packSha256, type HandOverStatus } from "@ziffr/pack/marketplace";
import { HAND_OVER_LIMITS, newToken, packNaming, UNCHOSEN_HANDLE } from "@ziffr/pack/marketplace-publish";
import { type Actor, Forbidden, Refused } from "./actor";
import { auditOrRefuse } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { marketplaceHandOverAddress, marketplaceHandOverStatus, MarketplaceUnavailable } from "./marketplace";
import { TAGS_SINCE } from "@ziffr/pack/pack-tag";
import { checkPack, checkPackValue, PACK_FORMAT, PACK_FORMAT_2, PACK_FORMAT_3, versionBelow } from "./pack";
import { parsed, slugOf, written, type Doc } from "./pack-draft-items";
import { statusIn, type PackDraftStatus } from "./pack-draft-status";
import { previewPackDraft } from "./pack-draft-steps";
import { assertMayHaveDrafts, mayHavePackDrafts, readPackDraft, replacePackDraft } from "./pack-drafts";
import { assertMayLeave, heldBack } from "./practice";
import { openRows, sealRow } from "./sealed-columns";

/** How long the Marketplace is left alone about one Hand-over, in seconds: when the person asks, when My Packs is opened,
 * and, once a version is published, either way (only a withdrawal can still change). */
export const PACK_STATUS_WAIT_SECONDS = { request: 15, open: 60, published: 3600 } as const;

/** What is said while the Marketplace connection is off. */
export const PACK_PUBLISH_OFF = "The Marketplace connection is off, so nothing can be published from here. An Installation Admin switches it on in the Settings of the Installation. Until then, download the file and upload it on the Marketplace.";

/** What of a Pack was last published, to tell the next version from. */
export type PackPublished = { id: string; version: string; parts: string[] };
type HandedOver = { nonce: string; file: string };
type Publishing = { pending?: HandedOver; sent?: HandedOver & { statusKey: string; at: string }; published?: PackPublished };

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/** Each item, Position and Repeat of a Pack, as "kind:key". */
function partsOf(doc: Doc): string[] {
  const keyed = (kind: string, list: unknown) => (Array.isArray(list) ? list.map((e) => `${kind}:${(e as { key?: unknown }).key}`) : []);
  return [
    ...Object.entries(doc.contents).flatMap(([kind, list]) => keyed(kind, list)),
    ...keyed("positions", doc.positions), ...keyed("repeats", doc.repeats),
  ];
}

/** The version after what was last published: a higher major number when an item, Position or Repeat is gone, the
 * minor when one is added, else the patch. The first is 1.0.0. */
export function nextPackVersion(published: PackPublished | undefined, parts: string[]): string {
  if (!published) return "1.0.0";
  const [major, minor, patch] = published.version.split(".").map(Number);
  const now = new Set(parts), before = new Set(published.parts);
  if (published.parts.some((p) => !now.has(p))) return `${major + 1}.0.0`;
  if (parts.some((p) => !before.has(p))) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** The first release that reads each format, and the first that reads a Pack's audience and logo (its Pack Tags came
 * later still: TAGS_SINCE). */
const FORMATS = [[PACK_FORMAT, "0.12"], [PACK_FORMAT_2, "0.20"], [PACK_FORMAT_3, "0.21"]] as const;
const AUDIENCE_AND_LOGO = "0.16";

/** The file a draft is handed over as. Ziffr sets what the person types nowhere: the id (`unpublished/<name>` before
 * the first publish), the version, the lowest format the content fits and the lowest Ziffr that reads it (never lower
 * than the file already asks for). Everything else stays as it is in the draft. */
export function preparedPackFile(doc: Doc, published?: PackPublished): { file: string; id: string; version: string } {
  const id = published?.id ?? `${UNCHOSEN_HANDLE}/${slugOf(doc.name)}`;
  const version = nextPackVersion(published, partsOf(doc));
  for (const [format, since] of FORMATS) {
    let least = format === PACK_FORMAT && (doc.audience !== undefined || doc.logo !== undefined) ? AUDIENCE_AND_LOGO : since;
    if (doc.tags !== undefined && versionBelow(least, TAGS_SINCE)) least = TAGS_SINCE;
    const asked = doc.ziffr?.replace(/^>=/, "");
    if (asked && versionBelow(least, asked)) least = asked;
    const next = { ...doc, format, id, version, ziffr: `>=${least}` };
    if (checkPackValue(next).ok) return { file: written(next), id, version };
  }
  // No format takes it: say why with the file's own.
  const next = { ...doc, id, version };
  const checked = checkPackValue(next);
  if (!checked.ok) throw new Refused(`This draft cannot be published as it is. ${checked.problems[0].path}: ${checked.problems[0].message}`);
  return { file: written(next), id, version };
}

/** Whether publishing is offered to the actor: "on", "practice" (a Practice Workspace lets nothing out), or "off" (no
 * drafts for them, or the Marketplace connection is off). */
export async function packPublishing(actor: Actor): Promise<"on" | "practice" | "off"> {
  if (!mayHavePackDrafts(actor) || !(await marketplaceHandOverAddress())) return "off";
  return (await heldBack(actor.workspaceId, "marketplace_publish")) ? "practice" : "on";
}

/** Refuses everyone and every state in which nothing may be published, and answers where a Hand-over goes. */
async function assertMayPublish(actor: Actor): Promise<URL> {
  assertMayHaveDrafts(actor);
  await assertMayLeave(actor.workspaceId, "marketplace_publish");
  const address = await marketplaceHandOverAddress();
  if (!address) throw new Refused(PACK_PUBLISH_OFF);
  return address;
}

const ID_SHAPE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** What a draft of the actor's own keeps of its publishing. Anyone else's is Forbidden. */
async function readPublishing(actor: Actor, id: string): Promise<{ publishing: Publishing; status: PackDraftStatus | null; rev: number }> {
  if (typeof id !== "string" || !ID_SHAPE.test(id)) throw new Forbidden();
  const { data, error } = await db().from("pack_drafts").select("id, publishing, publish_status, publish_rev")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", id);
  if (error) throw error;
  const [row] = await openRows("pack_drafts", actor.workspaceId, data);
  if (!row) throw new Forbidden();
  const publishing = typeof row.publishing === "string" ? (JSON.parse(row.publishing) as Publishing) : {};
  return { publishing, status: statusIn(row.publish_status), rev: row.publish_rev as number };
}

type Kept = { publishing: Publishing; status: PackDraftStatus | null };

/** Writes what `next` makes of what is kept, only over what it was made from: of two writes at once one is made again.
 * `next` answers null to write nothing. */
async function keep(actor: Actor, id: string, next: (was: Kept) => Kept | null): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const was = await readPublishing(actor, id);
    const now = next(was);
    if (!now) return false;
    const row = await sealRow("pack_drafts", actor.workspaceId, { id, publishing: JSON.stringify(now.publishing), publish_status: now.status ? JSON.stringify(now.status) : null });
    const { data, error } = await db().from("pack_drafts").update({ publishing: row.publishing, publish_status: row.publish_status, publish_rev: was.rev + 1 })
      .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", id).eq("publish_rev", was.rev).select("id");
    if (error) throw error;
    if (data?.length) return true;
  }
  throw new Refused("This draft was changed elsewhere at the same moment. Try again.");
}

/** What the browser submits: the Marketplace's address for the form, the file and a fresh nonce. */
export type PackHandOver = { address: string; file: string; nonce: string; id: string; version: string };

/** Prepares one Hand-over of the actor's own draft: refused while the draft has problems. Each one is written to the
 * Audit Log before the file leaves the server. */
export async function preparePackHandOver(actor: Actor, id: string): Promise<PackHandOver> {
  const address = await assertMayPublish(actor);
  // A version published since it was last asked decides the next one. A Marketplace that cannot be asked stops nothing:
  // its own checks refuse a version it already holds.
  await askStatus(actor, id, "request").catch((e) => { if (!(e instanceof MarketplaceUnavailable)) throw e; });
  const previewed = await previewPackDraft(actor, id);
  if (previewed.problems.length) throw new Refused(`This draft cannot be published while it has problems. ${previewed.problems[0].message}`);
  const draft = await readPackDraft(actor, id);
  const { publishing } = await readPublishing(actor, id);
  const doc = parsed(draft, "it cannot be published");
  const { file, id: packId, version } = preparedPackFile(doc, publishing.published);
  const checked = checkPack(file);
  if (!checked.ok) throw new Refused(`This draft cannot be published as it is. ${checked.problems[0].path}: ${checked.problems[0].message}`);
  if (Buffer.byteLength(file, "utf8") > HAND_OVER_LIMITS.fileBytes) throw new Refused("This Pack is larger than the Marketplace takes.");
  await auditOrRefuse(actor, { kind: "pack.handed_over", object: { type: "pack", id: packId, name: doc.name }, details: { version, marketplace: address.origin } });
  const nonce = newToken();
  await keep(actor, id, (was) => ({ ...was, publishing: { ...was.publishing, pending: { nonce, file } } }));
  return { address: address.href, file, nonce, id: packId, version };
}

/** Keeps the Status Key the Marketplace's window gave for the Hand-over with this nonce, which this draft prepared.
 * A later one for the same Hand-over replaces it. */
export async function keepPackStatusKey(actor: Actor, id: string, input: { nonce: string; statusKey: string }): Promise<void> {
  await assertMayPublish(actor);
  const nonce = input?.nonce, statusKey = input?.statusKey;
  if (typeof nonce !== "string" || !TOKEN_SHAPE.test(nonce) || typeof statusKey !== "string" || !TOKEN_SHAPE.test(statusKey)) {
    throw new Refused("That is no answer to a Hand-over.");
  }
  await keep(actor, id, ({ publishing }) => {
    const from = publishing.pending?.nonce === nonce ? publishing.pending : publishing.sent?.nonce === nonce ? publishing.sent : null;
    if (!from) throw new Refused("This answer belongs to an earlier Hand-over of this draft. Publish again.");
    if (publishing.sent?.statusKey === statusKey) return null;
    const naming = packNaming(from.file);
    if (!naming) throw new Refused("The file handed over cannot be read. Publish again.");
    const at = new Date().toISOString();
    return {
      publishing: { ...publishing, pending: publishing.pending?.nonce === nonce ? undefined : publishing.pending, sent: { nonce, file: from.file, statusKey, at } },
      status: { state: "waiting-for-person", ...naming, at },
    };
  });
}

/** Asks the Marketplace where the actor's own draft stands, because the person asked. Answers what is then kept. */
export async function refreshPackStatus(actor: Actor, id: string): Promise<PackDraftStatus | null> {
  await assertMayPublish(actor);
  await askStatus(actor, id, "request");
  return (await readPublishing(actor, id)).status;
}

/** Asks about each of the actor's own drafts that waits for an answer, when My Packs is opened. True when something
 * changed. A Marketplace that cannot be asked changes nothing and is not asked about the rest. */
export async function refreshPackStatuses(actor: Actor): Promise<boolean> {
  // Said outright, though nothing would be sent anyway: the demo is closed to every call here.
  refuseInDemo(actor);
  if ((await packPublishing(actor)) !== "on") return false;
  const { data, error } = await db().from("pack_drafts").select("id")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).not("publishing", "is", null);
  if (error) throw error;
  let changed = false;
  for (const { id } of data) {
    try {
      changed = (await askStatus(actor, id as string, "open")) || changed;
    } catch (e) {
      if (e instanceof MarketplaceUnavailable) break;
      if (!(e instanceof Refused)) throw e;
    }
  }
  return changed;
}

/** Takes the right to ask now: false when the Marketplace was asked too recently. One statement each, so that of two
 * requests at once only one asks. */
async function claimAsking(actor: Actor, id: string, seconds: number): Promise<boolean> {
  const claim = () => db().from("pack_drafts").update({ status_asked_at: new Date().toISOString() })
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", id);
  const first = await claim().is("status_asked_at", null).select("id");
  if (first.error) throw first.error;
  if (first.data.length) return true;
  const later = await claim().lt("status_asked_at", new Date(Date.now() - seconds * 1000).toISOString()).select("id");
  if (later.error) throw later.error;
  return later.data.length > 0;
}

/** Asks the Marketplace about the draft's last Hand-over, unless nothing can change any more or it was asked too
 * recently. True when the state or the draft changed. Callers have checked that the actor may publish. */
async function askStatus(actor: Actor, id: string, why: "request" | "open"): Promise<boolean> {
  const { publishing, status } = await readPublishing(actor, id);
  const sent = publishing.sent;
  // A refused version and a dropped Hand-over stay as they are.
  if (!sent || status?.state === "refused" || status?.state === "expired") return false;
  const wait = status?.state === "published" ? PACK_STATUS_WAIT_SECONDS.published : PACK_STATUS_WAIT_SECONDS[why];
  if (!(await claimAsking(actor, id, wait))) return false;
  const text = await marketplaceHandOverStatus(sent.statusKey);
  let heard: { value: HandOverStatus; file: string } | null = null;
  if (text !== null) {
    const read = checkHandOverStatus(text, sent.file);
    if (!read.ok) throw new MarketplaceUnavailable("The Marketplace's answer about this Pack could not be read.");
    heard = read;
  }
  let published: PackPublished | null = null;
  let changed = false;
  await keep(actor, id, (was) => {
    // A newer Hand-over arrived while this one was asked about.
    if (was.publishing.sent?.statusKey !== sent.statusKey) return null;
    const now = new Date().toISOString();
    const next = heard ? statusOf(heard, sent.file, now) : was.status && { ...was.status, unknown: true as const };
    if (!next) return null;
    changed = was.status?.state !== next.state || was.status?.unknown !== next.unknown;
    // A withdrawn version was published, so the next one comes after it.
    if (heard && (next.state === "published" || next.state === "withdrawn")) {
      published = { id: next.id, version: next.version, parts: partsOf(JSON.parse(heard.file) as Doc) };
    }
    return { publishing: { ...was.publishing, ...(published ? { published } : {}) }, status: next };
  });
  if (published && changed) await takeName(actor, id, published);
  return changed;
}

/** The state to keep for an answer that was held to the file sent. */
function statusOf({ value, file }: { value: HandOverStatus; file: string }, sent: string, at: string): PackDraftStatus {
  if (value.state === "expired") return { state: "expired", ...packNaming(sent)!, at };
  const { state, id, version } = value;
  return {
    state, id, version, at,
    ...(value.state === "held" ? { reasons: value.reasons } : {}),
    ...(value.state === "refused" ? { findings: value.findings } : {}),
    ...(value.state === "withdrawn" ? { reason: value.reason } : {}),
    // Worked out from Ziffr's own copy of the file, for the owner to compare where they release it.
    ...(state === "waiting-for-release" ? { fingerprint: packSha256(file) } : {}),
  };
}

/** After publishing, the draft takes the published id and version. A draft saved meanwhile, or one that no longer
 * passes the checks, stays as it is: the next publish sets both anyway. */
async function takeName(actor: Actor, id: string, published: PackPublished): Promise<void> {
  try {
    const draft = await readPackDraft(actor, id);
    const doc = parsed(draft, "it keeps its id and version");
    if (doc.id === published.id && doc.version === published.version) return;
    await replacePackDraft(actor, id, written({ ...doc, id: published.id, version: published.version }), { ifUpdatedAt: draft.updatedAt });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
  }
}
