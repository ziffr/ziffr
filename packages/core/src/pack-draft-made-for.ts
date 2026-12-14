// "Made for" on a Pack Draft (spec 0073, decision 13; GLOSSARY: Made For, Pack Draft): the sizes of screen the creator
// says the Pack is made for, kept in the file as `madeFor`, and their tick that they looked at those sizes, which stays
// in Ziffr and never goes into the file. The tick holds for the contents it was given for and no others, so a file that
// says what it is made for still needs it here before it is published.
// Security: the draft's creator's alone (pack-drafts.ts refuses everyone else, the demo and the switch); what comes from
// the browser is untrusted and read field by field.
import { createHash } from "node:crypto";
import { knownMadeFor, type PackSize } from "@ziffr/pack";
import { Refused, type Actor } from "./actor";
import { parsed, written, type Doc } from "./pack-draft-items";
import { keepPublishing, readPublishing } from "./pack-draft-record";
import { readPackDraft, replacePackDraft, type PackDraft } from "./pack-drafts";
import { holdToContent } from "./pack-export";

/** The parts of a Pack that decide what its preview shows. Id, version and format are Ziffr's and are not among them. */
const SHOWN = ["contents", "guide", "setUp", "positions", "repeats", "madeFor"] as const;

/** Which contents a tick was given for: a hash of the parts of the draft's file that are shown. */
function fingerprintOf(document: string): string {
  const doc = JSON.parse(document) as Record<string, unknown>;
  return createHash("sha256").update(JSON.stringify(SHOWN.map((key) => doc[key] ?? null))).digest("base64url");
}

/** What step 4 shows under "Made for": the sizes the file says, and whether the tick holds for the draft as it is. */
export type PackDraftMadeFor = { updatedAt: string; sizes: PackSize[]; looked: boolean };

/** "Made for" of a draft already read for the actor, who is its creator. */
export async function madeForOf(actor: Actor, draft: PackDraft): Promise<PackDraftMadeFor> {
  const { publishing } = await readPublishing(actor, draft.id);
  let sizes: PackSize[] = [];
  let looked = false;
  try {
    sizes = knownMadeFor((JSON.parse(draft.document) as Doc).madeFor);
    looked = sizes.length > 0 && publishing.looked === fingerprintOf(draft.document);
  } catch {
    // A file that cannot be read says nothing, and nothing was looked at.
  }
  return { updatedAt: draft.updatedAt, sizes, looked };
}

/** Saves what the draft's creator says under "Made for": the sizes go into the file, and the tick is kept for the
 * contents as they are now, or taken away. `seen` is the draft's `updatedAt` as the screen showed it, so that nobody
 * confirms contents they have not seen. */
export async function savePackDraftMadeFor(actor: Actor, id: string, input: unknown): Promise<void> {
  const draft = await readPackDraft(actor, id);
  const { seen, sizes, looked } = (input && typeof input === "object" ? input : {}) as { seen?: unknown; sizes?: unknown; looked?: unknown };
  const known = knownMadeFor(sizes);
  if (!Array.isArray(sizes) || !known.length || known.length !== sizes.length) throw new Refused("Say whether the Starter Kit is made for desktop, phone or both.");
  if (typeof looked !== "boolean") throw new Refused("Say whether you looked at these sizes.");
  if (seen !== draft.updatedAt) throw new Refused("This draft was saved elsewhere in the meantime. Nothing was saved: look again.");
  const doc = parsed(draft, "it cannot say what it is made for");
  // The text the tick is for: the one seen, or the one written from it here, never one read afterwards.
  let text = draft.document;
  if (JSON.stringify(doc.madeFor) !== JSON.stringify(known)) {
    const next = { ...doc, madeFor: known };
    holdToContent(next);
    text = written(next);
    await replacePackDraft(actor, id, text, { ifUpdatedAt: draft.updatedAt });
  }
  const fingerprint = looked ? fingerprintOf(text) : undefined;
  await keepPublishing(actor, id, (was) => ({ ...was, publishing: { ...was.publishing, looked: fingerprint } }));
}
