// Pack Drafts out and in (spec 0073, ticket 2; GLOSSARY: Pack Draft, Pack). A creator takes a draft's file out, changes
// it with any editor or assistant, and brings it back. A file that is to replace a draft is first compared with it, item
// by item by its key as a Pack update does, so that nothing leaves a draft without being named.
// Security: an uploaded file is untrusted. Its size is looked at first, then the Pack's checks run, here on the server,
// and nothing is written unless it passes. Who may read or change a draft is pack-drafts.ts's to decide: every
// operation here reads and writes through it. What is returned of a file or a draft goes only to the draft's creator.
import { type Actor, Refused } from "./actor";
import { canonical } from "./api-submissions";
import type { Problem } from "./json-check";
import { checkPack, type Pack } from "./pack";
import { assertDraftOffersStay } from "./pack-draft-offered";
import { assertMayHaveDrafts, createPackDraft, draftTextFault, offeredKept, PACK_DRAFT_CHANGED, readPackDraft, replacePackDraft, type PackDraftSources } from "./pack-drafts";

/** One thing the uploaded file does to a draft. `takesOut` names what a changed item no longer has beside its own
 * description, such as its Repeat. */
export type PackDraftChange = { change: "added" | "changed" | "removed"; part: string; name: string; takesOut: string[] };

/** What a sound file would do to a draft it may replace. `unlisted` says why the list is empty: the text is the same,
 * only its layout differs, or only the order of things (or an empty list) differs. */
export type PackDraftComparison = { changes: PackDraftChange[]; unlisted: "nothing" | "layout" | "order" | null };

/** An uploaded file that is no Pack a draft can keep: every problem, each with its line. Nothing was changed. */
export type PackDraftProblems = { kind: "problems"; problems: Problem[] };

/** What became of a file uploaded as a new draft. */
export type PackDraftUploaded = PackDraftProblems | { kind: "added"; id: string };

/** What a file uploaded to a draft turns out to be. Nothing was changed by looking. `seen` is the draft as it was
 * compared, to hand back when replacing it. */
export type PackDraftOffer = PackDraftProblems | { kind: "other-pack"; name: string; id: string; draftPackId: string } | ({ kind: "compared"; seen: string } & PackDraftComparison);

/** The lists of a Pack's contents: what one item of each is called, and the field its description is in. */
const ITEMS = [
  ["metrics", "Metric", "metric"],
  ["dashboards", "Dashboard Template", "template"],
  ["widgets", "Widget Template", "template"],
  ["decks", "Deck Template", "template"],
  ["workflows", "Workflow Template", "template"],
  ["views", "View Design", "design"],
  ["analyses", "Analysis Recipe", "recipe"],
  ["themes", "Theme", "theme"],
  ["looks", "App Look", null],
] as const;

/** What stands beside an item's description, in a person's words. */
const BESIDE: Record<string, string> = {
  ask: "how it is asked", comesFrom: "where it comes from", editors: "who edits it", from: "where it was copied from",
  per: "its Repeat", standIn: "its Stand-in", submitters: "who submits it", total: "its Total", viewers: "who sees it",
};

/** What a Pack says of itself, outside its items, Positions and Repeats. */
const ABOUT: Record<string, string> = {
  format: "File format", name: "Name", version: "Version", summary: "Summary", author: "Author", license: "License",
  ziffr: "Ziffr version it needs", whatsNew: "What’s new", audience: "Audience", tags: "Tags", madeFor: "Made for", logo: "Logo", listing: "Listing", feeds: "Feeds",
  basedOn: "Based on", guide: "Guide", setUp: "Set-up questions",
};

type Loose = Record<string, unknown>;
const object = (v: unknown): Loose => (v && typeof v === "object" && !Array.isArray(v) ? (v as Loose) : {});
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const byKey = (list: unknown) => new Map((Array.isArray(list) ? list : []).map((v) => [String(object(v).key), object(v)]));

/** What a list of keyed things gains, changes and loses; `field` is where a thing's description is, if not in itself. */
function compareList(part: string, field: string | null, before: unknown, after: unknown): PackDraftChange[] {
  const [old, now] = [byKey(before), byKey(after)];
  const called = (v: Loose, key: string) => {
    const name = (field ? object(v[field]) : v).name;
    return typeof name === "string" && name ? name : key;
  };
  const out: PackDraftChange[] = [];
  for (const [key, v] of old) {
    const next = now.get(key);
    if (!next) {
      out.push({ change: "removed", part, name: called(v, key), takesOut: [] });
    } else if (!same(v, next)) {
      const [was, is] = [called(v, key), called(next, key)];
      const takesOut = Object.keys(v).filter((k) => !(k in next)).map((k) => (Object.hasOwn(BESIDE, k) ? BESIDE[k] : k));
      out.push({ change: "changed", part, name: was === is ? is : `${is} (was ${was})`, takesOut });
    }
  }
  for (const [key, v] of now) if (!old.has(key)) out.push({ change: "added", part, name: called(v, key), takesOut: [] });
  return out;
}

/** What replacing one Pack file with another adds, changes and removes. Both are texts of the same Pack; the old one is
 * read as it is written, so it need not pass today's checks. */
export function comparePackTexts(before: string, after: string): PackDraftComparison {
  if (before === after) return { changes: [], unlisted: "nothing" };
  const [old, now] = [object(JSON.parse(before)), object(JSON.parse(after))];
  const changes: PackDraftChange[] = [];
  for (const k of new Set([...Object.keys(old), ...Object.keys(now)])) {
    if (k === "id" || k === "contents" || k === "positions" || k === "repeats") continue;
    const change = !(k in old) ? "added" : !(k in now) ? "removed" : same(old[k], now[k]) ? null : "changed";
    if (change) changes.push({ change, part: "About the Starter Kit", name: Object.hasOwn(ABOUT, k) ? ABOUT[k] : k, takesOut: [] });
  }
  changes.push(...compareList("Position", null, old.positions, now.positions), ...compareList("Repeat", null, old.repeats, now.repeats));
  for (const [list, part, field] of ITEMS) changes.push(...compareList(part, field, object(old.contents)[list], object(now.contents)[list]));
  return { changes, unlisted: changes.length ? null : same(old, now) ? "layout" : "order" };
}

/** Which items of a new text are still what was copied from the Workspace: those that both texts hold, in the list
 * their source names (“metric:5” in `metrics`), saying the same. Anything else under an old key is someone's own writing,
 * which a later copy must not take for that Workspace thing: a formula or a Slot would then point at it. */
export function stillTaken(before: string, after: string, takenFrom: PackDraftSources): PackDraftSources {
  const [old, now] = [before, after].map((text) => object(object(JSON.parse(text)).contents));
  return Object.fromEntries(Object.entries(takenFrom).filter(([key, from]) => {
    const kind = String(from).split(":")[0];
    // A saved Widget Template and a widget of a dashboard are listed together.
    const list = kind === "saved-widget" ? "widgets" : `${kind}s`;
    const [was, is] = [byKey(old[list]).get(key), byKey(now[list]).get(key)];
    return was !== undefined && is !== undefined && same(was, is);
  }));
}

/** The Pack an uploaded text is, or every problem it has: the size first, then the Pack's checks. */
function checkUpload(text: unknown): { ok: true; text: string; pack: Pack } | { ok: false; problems: Problem[] } {
  const fault = draftTextFault(text);
  if (fault) return { ok: false, problems: [{ path: "", line: null, message: fault }] };
  const checked = checkPack(text as string);
  return checked.ok ? { ok: true, text: text as string, pack: checked.pack } : { ok: false, problems: checked.problems };
}

/** A draft's file as it is to be saved: exactly the stored text, named after the Pack's id. */
export async function downloadPackDraft(actor: Actor, id: string): Promise<{ document: string; fileName: string }> {
  const draft = await readPackDraft(actor, id);
  // An item made from an offered number leaves only while its Offer still has Beyond members on.
  await assertDraftOffersStay(actor, draft);
  const { document } = draft;
  const slug = String(object(JSON.parse(document)).id ?? "").split("/").pop()!.replace(/[^a-z0-9-]+/gi, "").slice(0, 80);
  return { document, fileName: `${slug || "pack"}.pack.json` };
}

/** Makes a new draft of an uploaded file, or says what is wrong with it and makes none. A file imported from GitHub
 * (pack-draft-github.ts) comes with its address, which the draft keeps. */
export async function uploadPackDraft(actor: Actor, text: string, githubAddress?: string): Promise<PackDraftUploaded> {
  assertMayHaveDrafts(actor);
  const upload = checkUpload(text);
  if (!upload.ok) return { kind: "problems", problems: upload.problems };
  const { id } = await createPackDraft(actor, upload.text, {}, githubAddress);
  return { kind: "added", id };
}

/** Compares an uploaded file with one of the actor's drafts, and changes nothing. */
export async function comparePackDraftUpload(actor: Actor, id: string, text: string): Promise<PackDraftOffer> {
  const draft = await readPackDraft(actor, id);
  const upload = checkUpload(text);
  if (!upload.ok) return { kind: "problems", problems: upload.problems };
  const draftPackId = String(object(JSON.parse(draft.document)).id ?? "");
  // Both ids are said: two files of one Pack often carry the same name, and only the id tells them apart.
  if (draftPackId !== upload.pack.id) return { kind: "other-pack", name: upload.pack.name, id: upload.pack.id, draftPackId };
  return { kind: "compared", seen: draft.updatedAt, ...comparePackTexts(draft.document, upload.text) };
}

/** The shape of a draft's `updatedAt` as the database says it. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

/** Replaces a draft with an uploaded file of the same Pack, only if the draft is still the one it was compared with
 * (`seen`). The file is checked again: what was compared stayed in the browser. A text that is the draft's already
 * changes nothing. Where an item came from is kept only for items the file leaves as they were (`stillTaken`). */
export async function replacePackDraftFromUpload(actor: Actor, id: string, text: string, seen: string): Promise<PackDraftProblems | { kind: "replaced" }> {
  const draft = await readPackDraft(actor, id);
  const upload = checkUpload(text);
  if (!upload.ok) return { kind: "problems", problems: upload.problems };
  const draftPackId = String(object(JSON.parse(draft.document)).id ?? "");
  if (draftPackId !== upload.pack.id) throw new Refused(`This file's id is ${upload.pack.id} and your draft's is ${draftPackId}, so it replaces nothing. Add it as a new draft.`);
  if (typeof seen !== "string" || !MOMENT.test(seen) || seen !== draft.updatedAt) throw new Refused(PACK_DRAFT_CHANGED);
  if (upload.text !== draft.document) {
    const takenFrom = stillTaken(draft.document, upload.text, draft.takenFrom);
    // The Offers an item was made from stay with it however its words change here: only an item taken out of the file drops its record.
    const keys = new Set(Object.values(upload.pack.contents as Record<string, { key: string }[] | undefined>).flatMap((entries) => (entries ?? []).map((e) => e.key)));
    await replacePackDraft(actor, id, upload.text, { takenFrom, offered: offeredKept(draft.offered, keys), ifUpdatedAt: seen, changed: PACK_DRAFT_CHANGED });
  }
  return { kind: "replaced" };
}
