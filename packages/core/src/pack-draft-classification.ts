// Who a Pack Draft is for (spec 0140; GLOSSARY: Pack Audience, Unclassified, Pack Draft): the Business Functions,
// and Industries its creator answers before publishing, each with values or “Any”, kept in the file as `audience`
// (which may also name Company sizes and Kinds of customer; those are not asked). Publishing refuses a draft that leaves one open (pack-draft-publish.ts).
// Security: the draft's creator's alone (pack-drafts.ts refuses everyone else and the demo); what comes from the browser
// is untrusted and checked value by value by the Pack's own audience rules.
import { ANY_SINCE, AUDIENCE_SINCE, checkAudience, CLASSIFYING_PARTS, knownAudience, unclassifiedParts, type ClassifyingPart, type PackAudience } from "@ziffr/pack/audience";
import { Refused, type Actor } from "./actor";
import { versionBelow } from "./pack";
import { parsed, written } from "./pack-draft-items";
import { readPackDraft, replacePackDraft } from "./pack-drafts";
import { holdToContent } from "./pack-export";

/** What the publish screen shows: the answers so far, the parts still open and the draft's state for the save. */
export type PackDraftClassification = { audience: PackAudience; missing: ClassifyingPart[]; updatedAt: string };

/** The draft's answers and what is still open. */
export async function readPackDraftClassification(actor: Actor, id: string): Promise<PackDraftClassification> {
  const draft = await readPackDraft(actor, id);
  const audience = knownAudience(parsed(draft, "it cannot say whom it is for").audience);
  return { audience: audience ?? {}, missing: unclassifiedParts(audience), updatedAt: draft.updatedAt };
}

/** Saves the answers. `input` is `{ seen, functions, industries, employeeBands, segments, any }`: each part a list of
 * values (empty for none), `any` the parts that fit any; `seen` the draft's `updatedAt` the person looked at. A part may
 * stay open here; only publishing needs them all. Revenue bands and countries in the file are kept. */
export async function savePackDraftClassification(actor: Actor, id: string, input: unknown): Promise<void> {
  const draft = await readPackDraft(actor, id);
  const given = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const refused = new Refused("These answers are not ones a Starter Kit can give. Choose from the lists, or “Any”.");
  const any = given.any ?? [];
  if (!Array.isArray(any) || any.some((p) => !(CLASSIFYING_PARTS as readonly unknown[]).includes(p))) throw refused;
  const answers: Record<string, unknown> = any.length ? { any: CLASSIFYING_PARTS.filter((p) => any.includes(p)) } : {};
  for (const part of CLASSIFYING_PARTS) {
    const values = given[part] ?? [];
    if (!Array.isArray(values)) throw refused;
    if (values.length) answers[part] = values;
  }
  if (given.seen !== draft.updatedAt) throw new Refused("This draft was saved elsewhere in the meantime. Nothing was saved: look again.");
  const doc = parsed(draft, "it cannot say whom it is for");
  const { revenueBands, countries } = doc.audience ?? {};
  const audience = { ...answers, ...(revenueBands ? { revenueBands } : {}), ...(countries ? { countries } : {}) } as PackAudience;
  const empty = Object.keys(audience).length === 0;
  const problems: string[] = [];
  // The minimum is set below, so the values are checked against the newest one.
  if (!empty) checkAudience(audience, `>=${ANY_SINCE}`, (_, message) => problems.push(message));
  if (problems.length) throw refused;
  const next = { ...doc, audience: empty ? undefined : audience };
  // The minimum rises with what the answers use, so the draft's own checks still pass.
  const least = audience.any?.length ? ANY_SINCE : AUDIENCE_SINCE;
  if (!empty && (!doc.ziffr || versionBelow(doc.ziffr.replace(/^>=/, ""), least))) next.ziffr = `>=${least}`;
  holdToContent(next);
  await replacePackDraft(actor, id, written(next), { ifUpdatedAt: draft.updatedAt });
}
