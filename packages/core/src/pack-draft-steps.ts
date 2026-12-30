// The steps after the pick on a Pack Draft (spec 0073, ticket 4; GLOSSARY: Pack Draft, Pack, Pack Guide, Position,
// Repeat): "Tell people" (name, one sentence, author, logo, license, where each number comes from, the Pack Guide),
// "Set-up questions", and what the "Preview" shows. Every function takes the Actor first.
// Security: only the draft's creator gets here (pack-drafts.ts refuses everyone else, the demo and the switch). What
// comes from a browser is untrusted: each field is read by its own name, nothing else of the document can be set, and a
// result that fails the checks of a Pack saves nothing. A draft saved elsewhere meanwhile is not written over.
// Visibility: a logo is taken only from a Theme of the actor's Workspace or from the picture sent; guides and questions
// are offered only from installed Packs of that Workspace. A Pack holds no value and no person, and the author's name
// is what its creator typed, or what the file they brought says: never the account's name.
import { Refused, type Actor } from "./actor";
import { checkPack, PACK_FORMAT, PACK_FORMAT_2, type Pack } from "./pack";
import { PACK_DRAFT_NO_AUTHOR, PACK_DRAFT_SUMMARY, parsed, written, type Doc } from "./pack-draft-items";
import { madeForOf, type PackDraftMadeFor } from "./pack-draft-made-for";
import { readPackDraft, replacePackDraft, type PackDraft } from "./pack-drafts";
import { exportOptions, themeLogoForExport, type ExportChoice, holdToContent } from "./pack-export";
import { knownOfPicked, type PackGuideDraft } from "./pack-export-guide";
import { fillWith } from "./pack-draft-feed";
import { comesFromOf, comesFromProblems, type ComesFromChoice, type ComesFromProblem } from "./pack-export-numbers";
import { withSetUp, type PackSetUpChoice, type PackSetUpProblem } from "./pack-export-set-up";
import { tryOfChecked, type PackExportTry } from "./pack-export-try";
import { contentsText, guideFromText, guideToText, type GuideProblem, type PackGuideText } from "./pack-guide-text";
import { previewOfChecked, type PackPreview } from "./packs";
import { PACK_GUIDE_SECTIONS } from "@ziffr/pack/pack-guide";
import { cleanLogo, logoProblem, PACK_LOGO_MAX_BYTES } from "@ziffr/pack/logo";
import { privateDataIn } from "@ziffr/pack/private-data";
import { typedPackTags } from "@ziffr/pack/pack-tag";
import { itemsWithOffersGone } from "./pack-draft-offered";

/** The two licenses step 2 offers, the first by default; a file that names another keeps it until one is chosen. */
export const PACK_DRAFT_LICENSES = ["CC-BY-4.0", "MIT"] as const;

type Numbers = PackGuideDraft["numbers"];
type Entry = NonNullable<Pack["contents"]["metrics"]>[number];

const metricsOf = (doc: Doc) => (doc.contents.metrics ?? []) as unknown as Entry[];
/** The numbers someone or something sends: neither worked out from others nor added up. */
const isSent = (m: Entry) => m.metric.formula === undefined && !m.total;
const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** What installed Packs know of the draft's items, by where each was copied from. */
function knownOfDraft(actor: Actor, draft: PackDraft, doc: Doc) {
  const sent = new Set(metricsOf(doc).filter(isSent).map((m) => m.key));
  const taken = Object.entries(draft.takenFrom).map(([key, ref]) => [key, String(ref)] as const);
  const from = (kind: string) => taken.flatMap(([, ref]) => (ref.startsWith(`${kind}:`) ? [Number(ref.slice(kind.length + 1))] : []));
  const choice: ExportChoice = { metrics: from("metric"), themes: from("theme") };
  const numbers = new Map(taken.flatMap(([key, ref]): [string, string][] => (sent.has(key) ? [[ref, key]] : [])));
  return knownOfPicked(actor, doc.id, choice, numbers, doc);
}

const numbersOf = (doc: Doc, said: Awaited<ReturnType<typeof knownOfDraft>>["said"]): Numbers =>
  metricsOf(doc).filter(isSent).map((m) => ({ ref: m.key, name: m.metric.name, period: m.metric.period, said: said.get(m.key) ?? null }));

/** Refuses a save made on a draft that was saved elsewhere since it was read. */
function assertSeen(draft: PackDraft, seen: unknown): void {
  if (seen !== draft.updatedAt) throw new Refused("This draft was saved elsewhere in the meantime. Nothing was saved: look again.");
}

/** What "Tell people" starts with: the draft's own words, and what installed Packs know of its numbers and guide. A
 * number is named by its key in the Pack. */
export type PackDraftAbout = {
  id: string; updatedAt: string; name: string; summary: string; author: string; license: string;
  /** The Pack Tags the file has, as the Tags field holds them: separated by commas. */
  tags: string;
  /** The Pack's logo as it may be shown, and the Themes of the Workspace one may be taken from. */
  logo: string | null;
  themes: { id: number; name: string }[];
  numbers: Numbers;
  comesFrom: ComesFromChoice;
  /** The template the file names for each number, by its ref. */
  feedTemplates: Record<string, string>;
  /** The names of what the file holds, as the guide's "Each part" starts with. */
  contents: string;
  /** The guide the file has, as its fields hold it; null when it has none. */
  guide: PackGuideText | null;
  installed: PackGuideDraft["installed"];
  /** The first screen's sentence, written in "Set-up questions": it shows in the place of the one sentence on a card
   * without a screenshot and at the top of the kit's page. */
  setUpLine: string | null;
};

/** What "Tell people" starts with (the draft's creator); nothing is written. */
export async function packDraftAbout(actor: Actor, id: string): Promise<PackDraftAbout> {
  const draft = await readPackDraft(actor, id);
  const doc = parsed(draft, "it cannot be described");
  const [known, options] = await Promise.all([knownOfDraft(actor, draft, doc), exportOptions(actor)]);
  const comesFrom: ComesFromChoice = Object.fromEntries(metricsOf(doc).filter(isSent).flatMap((m) => {
    const from = m.comesFrom ?? known.said.get(m.key);
    return from ? [[m.key, from]] : [];
  }));
  return {
    id: draft.id, updatedAt: draft.updatedAt, name: doc.name, summary: doc.summary === PACK_DRAFT_SUMMARY ? "" : doc.summary, author: doc.author.name === PACK_DRAFT_NO_AUTHOR ? "" : doc.author.name, license: doc.license,
    tags: typedPackTags(doc.tags).join(", "),
    logo: cleanLogo(doc.logo, PACK_LOGO_MAX_BYTES),
    themes: options.themes.filter((t) => t.hasLogo).map(({ id: theme, name }) => ({ id: theme, name })),
    numbers: numbersOf(doc, known.said), comesFrom,
    feedTemplates: Object.fromEntries((doc.feeds ?? []).flatMap((f) => f.fills.map((key) => [key, f.template]))),
    contents: contentsText(doc.contents),
    guide: doc.guide ? guideToText(doc.guide) : null,
    installed: known.installed,
    setUpLine: doc.setUp?.line ?? null,
  };
}

/** The logo chosen: the one the file has, none, that of a Theme, or a picture sent as a data address. */
export type PackDraftLogo = { keep: true } | { none: true } | { themeId: number } | { data: string };
/** What "Tell people" saves. `seen` is the draft's `updatedAt` the form was filled from; `guide` null leaves the Pack
 * without one; `tags` is the Tags field as typed, empty for none and left out to keep what the file has. */
export type PackDraftAboutInput = { seen: string; name: string; summary: string; author: string; license: string; tags?: string; logo: PackDraftLogo; comesFrom: ComesFromChoice; guide: PackGuideText | null; /** The Automation Template that fills a number another system sends, by its ref; "" none. */ feedTemplates?: Record<string, string> };
/** A thing a field may not hold; `field` is empty where no field of the step is meant. */
export type PackDraftFieldProblem = { field: string; message: string };
/** What saving "Tell people" did: saved, or nothing saved and why, field by field. */
export type PackDraftAboutSaved = { saved: true } | { saved: false; problems: PackDraftFieldProblem[]; guide: GuideProblem[]; numbers: ComesFromProblem[] };

const ABOUT_FIELDS: Record<string, string> = { name: "name", summary: "summary", "author.name": "author", author: "author", license: "license", logo: "logo" };
const sameGuide = (a: PackGuideText, b: Record<string, unknown>) => PACK_GUIDE_SECTIONS.every(({ key }) => (a[key] ?? "") === (typeof b[key] === "string" ? (b[key] as string) : ""));

/** Saves "Tell people" into the draft (its creator): only these fields change. Nothing is saved when the result would
 * not pass the checks of a Pack. */
export async function savePackDraftAbout(actor: Actor, id: string, input: unknown): Promise<PackDraftAboutSaved> {
  const draft = await readPackDraft(actor, id);
  const x = record(input);
  assertSeen(draft, x.seen);
  const doc = parsed(draft, "it cannot be described");
  const problems: PackDraftFieldProblem[] = [];
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  doc.name = text(x.name);
  // A sentence or an author left empty stays unfilled, so the rest can be saved; Publish waits for both.
  doc.summary = text(x.summary) || PACK_DRAFT_SUMMARY;
  doc.author = { ...doc.author, name: text(x.author) || PACK_DRAFT_NO_AUTHOR };
  if ((PACK_DRAFT_LICENSES as readonly unknown[]).includes(x.license)) doc.license = x.license as Pack["license"];
  else if (x.license !== doc.license) problems.push({ field: "license", message: "Choose one of the licenses." });

  if (typeof x.tags === "string") {
    const tags = typedPackTags(x.tags);
    if (tags.length) doc.tags = tags;
    else delete doc.tags;
  }

  const logo = record(x.logo);
  if (logo.none === true) delete doc.logo;
  else if (logo.themeId !== undefined) {
    const picture = await themeLogoForExport(actor, logo.themeId as number);
    if (picture) doc.logo = picture;
    else problems.push({ field: "logo", message: "That Theme has no logo a Starter Kit may carry." });
  } else if (logo.data !== undefined) {
    const picture = cleanLogo(logo.data, PACK_LOGO_MAX_BYTES);
    if (picture) doc.logo = picture;
    else problems.push({ field: "logo", message: `The logo ${logoProblem(logo.data, PACK_LOGO_MAX_BYTES) ?? "holds something a logo may not, such as a script or an address."}` });
  } else if (logo.keep !== true) problems.push({ field: "logo", message: "Choose a logo, or none." });

  const numbers = comesFromProblems(x.comesFrom);
  for (const m of metricsOf(doc).filter(isSent)) {
    if (!numbers.some((p) => p.ref === m.key)) m.comesFrom = comesFromOf(x.comesFrom, m.key, m.metric.name);
    // A template stays only with a number another system sends. Left out of the input: the file's own stays.
    const template = x.feedTemplates === undefined ? undefined : record(x.feedTemplates)[m.key];
    if (m.comesFrom?.by !== "system") fillWith(doc, m.key, "");
    else if (template !== undefined) fillWith(doc, m.key, String(template));
  }

  let guideProblems: GuideProblem[] = [];
  if (x.guide === null) delete doc.guide;
  else if (!doc.guide || !sameGuide(guideToText(doc.guide), record(x.guide))) {
    // A guide whose words are as they were stays as the file writes it.
    const made = guideFromText(x.guide);
    guideProblems = made.problems;
    if (made.guide) doc.guide = made.guide;
    else if (!made.problems.length) delete doc.guide;
  }

  // What these fields add is part of the second format; a file of a later one stays what it is.
  if (doc.format === PACK_FORMAT && (doc.guide || metricsOf(doc).some((m) => m.comesFrom))) doc.format = PACK_FORMAT_2;
  // Pack Tags need a later Ziffr than the file may ask for yet.
  holdToContent(doc);

  const next = written(doc);
  const checked = checkPack(next);
  if (!checked.ok) {
    for (const p of checked.problems) {
      const entry = /^contents\.metrics\[(\d+)\]\.comesFrom/.exec(p.path);
      const section = /^guide\.(\w+)/.exec(p.path)?.[1];
      const tag = /^tags(?:\[(\d+)\])?$/.exec(p.path);
      if (entry) numbers.push({ ref: metricsOf(doc)[Number(entry[1])].key, message: p.message });
      else if (tag) problems.push({ field: "tags", message: tag[1] === undefined ? p.message : `“${String(doc.tags?.[Number(tag[1])]).slice(0, 40)}” ${p.message}` });
      else if (section || p.path === "guide") guideProblems.push({ section: PACK_GUIDE_SECTIONS.find((s) => s.key === section)?.key ?? null, line: null, message: p.message });
      else if (/^contents\.themes\[\d+\]\.theme\b.*logo/.test(p.path)) problems.push({ field: "logo", message: `A Theme in this Starter Kit uses the Starter Kit’s logo: ${p.message}` });
      else {
        const field = ABOUT_FIELDS[p.path] ?? "";
        problems.push({ field, message: field || !p.path ? p.message : `${p.path}: ${p.message}` });
      }
    }
  }
  if (problems.length || numbers.length || guideProblems.length) return { saved: false, problems, guide: guideProblems, numbers };
  await replacePackDraft(actor, draft.id, next, { ifUpdatedAt: draft.updatedAt });
  return { saved: true };
}

/** What "Set-up questions" starts with: what the file asks already, the things a question may be about, and the
 * questions of installed Packs offered again. A number, a Position and a Repeat are named by their key in the Pack. */
export type PackDraftSetUp = {
  id: string; updatedAt: string;
  /** Whether the draft came from a file on GitHub, so that it can be checked there again. */
  fromGithub: boolean;
  setUp: PackSetUpChoice;
  numbers: Numbers;
  positions: { key: string; name: string }[];
  repeats: { key: string; name: string }[];
  setUps: NonNullable<PackGuideDraft["setUps"]>;
  /** What a try of the installer's screens walks through, of the draft as it is saved. */
  tried: PackExportTry;
};

/** The set-up questions a file already has, as the form holds them. */
function askedOf(doc: Doc): PackSetUpChoice {
  const some = <T>(list: [string, T][]) => (list.length ? Object.fromEntries(list) : undefined);
  const positions = some((doc.positions ?? []).flatMap((p): [string, { question?: string; hint?: string }][] =>
    p.question || p.hint ? [[p.key, { ...(p.question ? { question: p.question } : {}), ...(p.hint ? { hint: p.hint } : {}) }]] : []));
  const repeats = some((doc.repeats ?? []).flatMap((r): [string, { question: string }][] => (r.question ? [[r.key, { question: r.question }]] : [])));
  const asks = some(metricsOf(doc).filter(isSent).flatMap((m) => (m.ask ? [[m.key, m.ask] as [string, NonNullable<Entry["ask"]>]] : [])));
  return { ...(doc.setUp ?? {}), ...(positions ? { positions } : {}), ...(repeats ? { repeats } : {}), ...(asks ? { asks } : {}) };
}

/** A copy of a part of the file without some of its keys. */
const without = (part: object, ...keys: string[]) => Object.fromEntries(Object.entries(part).filter(([key]) => !keys.includes(key)));

/** The draft without anything the form asks about, so that a field left empty is gone from the file. */
function unasked(doc: Doc): Pack {
  const { positions, repeats, contents } = doc;
  const metrics = contents.metrics && metricsOf(doc).map((m) => (isSent(m) ? without(m, "ask") : m));
  return {
    ...without(doc, "setUp"),
    ...(positions ? { positions: positions.map((p) => without(p, "question", "hint")) } : {}),
    ...(repeats ? { repeats: repeats.map((r) => without(r, "question")) } : {}),
    contents: { ...contents, ...(metrics ? { metrics } : {}) },
  } as unknown as Pack;
}

/** What "Set-up questions" starts with (the draft's creator); nothing is written. */
export async function packDraftSetUp(actor: Actor, id: string): Promise<PackDraftSetUp> {
  const draft = await readPackDraft(actor, id);
  const doc = parsed(draft, "its set-up questions cannot be written");
  const known = await knownOfDraft(actor, draft, doc);
  const checked = checkPack(draft.document);
  if (!checked.ok) throw new Refused("This draft does not pass the checks of a Starter Kit.");
  const named = (list: { key: string; name: string }[] | undefined) => (list ?? []).map(({ key, name }) => ({ key, name }));
  return {
    id: draft.id, updatedAt: draft.updatedAt, fromGithub: draft.githubAddress !== null, setUp: askedOf(doc), numbers: numbersOf(doc, known.said),
    positions: named(doc.positions), repeats: named(doc.repeats), setUps: known.setUps, tried: tryOfChecked(checked),
  };
}

/** What saving "Set-up questions" did: saved, or nothing saved and why, field by field. */
export type PackDraftSetUpSaved = { saved: true } | { saved: false; problems: PackSetUpProblem[] };

/** Saves the set-up questions into the draft (its creator). Nothing is saved when the result would not pass the checks
 * of a Pack. */
export async function savePackDraftSetUp(actor: Actor, id: string, input: unknown): Promise<PackDraftSetUpSaved> {
  const draft = await readPackDraft(actor, id);
  const x = record(input);
  assertSeen(draft, x.seen);
  const doc = parsed(draft, "its set-up questions cannot be written");
  const picked = new Map(metricsOf(doc).filter(isSent).map((m) => [m.key, m.key]));
  const made = withSetUp(unasked(doc), picked, x.setUp);
  // The steps to finish outside Ziffr (`setUp.next`) are not a field of this form: they stay as the file has them.
  if (made.pack.setUp && doc.setUp?.next) made.pack.setUp = { ...made.pack.setUp, next: doc.setUp.next };
  const next = written(made.pack);
  const checked = checkPack(next);
  if (!checked.ok) {
    return { saved: false, problems: checked.problems.map((p) => {
      const field = made.fields.get(p.path);
      return field ? { field, message: p.message } : { field: "", message: p.path ? `${p.path}: ${p.message}` : p.message };
    }) };
  }
  await replacePackDraft(actor, draft.id, next, { ifUpdatedAt: draft.updatedAt });
  return { saved: true };
}

/** Something to finish before the Pack is published, the step that finishes it and, where one is meant, the id on that
 * step's page of the place to finish it at. */
export type PackDraftToDo = { step: 1 | 2 | 3 | 4; message: string; at?: string };
/** What "Preview" shows: what is left to finish, and, of a file that passes the checks, what the installer sees. */
export type PackDraftPreviewed = { id: string; name: string; problems: PackDraftToDo[]; preview: PackPreview | null; tried: PackExportTry | null; madeFor: PackDraftMadeFor };

const stepOf = (path: string): PackDraftToDo["step"] =>
  /^madeFor\b/.test(path) ? 4 : /^(setUp|positions|repeats)\b|^contents\.metrics\[\d+\]\.ask\b/.test(path) ? 3
    : /^contents\b/.test(path) && !/\.comesFrom\b/.test(path) ? 1 : 2;

/** The id on a step's page that something at this path of the file is put right at. */
const anchorOf = (path: string): string | undefined => {
  const step = stepOf(path);
  if (step === 4) return "made-for";
  if (step === 3) return "set-up";
  if (step === 1) {
    const list = /^contents\.(\w+)/.exec(path)?.[1];
    return list && `in-${list}`;
  }
  if (/\.comesFrom\b/.test(path)) return "field-numbers";
  const field = /^(name|summary|author|tags|license|logo|guide)\b/.exec(path)?.[1];
  return field && `field-${field}`;
};

const toDo = (path: string, message: string): PackDraftToDo => ({ step: stepOf(path), message, at: anchorOf(path) });

const PLACES: Record<string, string> = { name: "The name", summary: "The one sentence", author: "The author", tags: "The Tags", guide: "The guide", setUp: "A set-up question", positions: "A role", repeats: "A list" };

/** A place of a Pack in words: the field, or the name of the thing in it. */
function placeOf(pack: Pack, path: string): string {
  const entry = /^contents\.(\w+)\[(\d+)\]/.exec(path);
  if (!entry) return PLACES[/^\w+/.exec(path)?.[0] ?? ""] ?? path;
  const list: unknown = record(pack.contents)[entry[1]];
  const e = record(Array.isArray(list) ? list[Number(entry[2])] : null);
  const name = [e.name, record(e.metric).name, record(e.template).name, record(e.theme).name, e.key].find((n) => typeof n === "string" && n);
  return name ? `“${String(name).slice(0, 60)}” in the Starter Kit` : path;
}

/** The texts that look like a person's own data, which the Marketplace refuses; the same rules as there. */
const privateToDos = (pack: Pack): PackDraftToDo[] => privateDataIn(pack).slice(0, 50).map(({ path, what }) =>
  toDo(path, `${placeOf(pack, path)} holds what looks like ${what} (${path}). A published Starter Kit holds no person’s data: take it out${stepOf(path) === 1 ? " in your Workspace and take the item again, or in the draft’s file" : ""}.`));

/** The name a document gives itself, even when it does not pass the checks. */
const nameIn = (document: string) => { try { return String(record(JSON.parse(document)).name ?? ""); } catch { return ""; } };

/** The draft as whoever installs it would see it, and what is left to finish (the draft's creator); nothing is
 * written. */
export async function previewPackDraft(actor: Actor, id: string): Promise<PackDraftPreviewed> {
  const draft = await readPackDraft(actor, id);
  const madeFor = await madeForOf(actor, draft);
  const checked = checkPack(draft.document);
  if (!checked.ok) return { id: draft.id, name: nameIn(draft.document), problems: checked.problems.map((p) => toDo(p.path, p.path ? `${p.path}: ${p.message}` : p.message)), preview: null, tried: null, madeFor };
  const { pack } = checked;
  const problems: PackDraftToDo[] = [
    ...(pack.summary === PACK_DRAFT_SUMMARY ? [toDo("summary", "Say in one sentence what the Starter Kit is for.")] : []),
    ...(pack.author.name === PACK_DRAFT_NO_AUTHOR ? [toDo("author", "Name the author of the Starter Kit.")] : []),
    ...privateToDos(pack),
    // An item made from an offered number whose Offer no longer has Beyond members on: the publish and download steps refuse it too.
    ...((await itemsWithOffersGone(actor, draft)).length ? [toDo("contents", "An item of this draft is made from numbers that are for the members of this Workspace only. Take that item out.")] : []),
    // Last: it is about what the rest of the list leaves to look at.
    ...(madeFor.looked ? [] : [toDo("madeFor", madeFor.sizes.length ? "Look at the preview, then tick “I looked at these sizes” under Made for." : "Say under Made for whether the Starter Kit is for desktop, phone or both, and that you looked.")]),
  ];
  // Nobody installs it here, so nothing stands in the way of looking.
  const preview = { ...(await previewOfChecked(actor, checked, { source: "upload", signed: false })), blocked: null };
  return { id: draft.id, name: pack.name, problems, preview, tried: tryOfChecked(checked), madeFor };
}
