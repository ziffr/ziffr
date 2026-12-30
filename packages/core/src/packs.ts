// Installing Packs from an uploaded file (spec 0030, GLOSSARY: Pack, Metric Catalog, Dashboard Template, Deck
// Template, Widget Template, Workflow Template, View Design, Analysis Recipe, Theme). Every function takes the Actor first.
// Security: a Pack is untrusted input. It is checked in full on the server (checkPack) before anything is shown or
// written, by Owners and Admins only (Owners for a Pack with Themes), never in the demo. Installing copies each item
// into the table it lives in today, in one database step, and creates no Metric, Workflow, dashboard or deck, sends
// nothing and changes nothing already in the Workspace. Items are matched by key through Maps, never as fields of a
// plain object, so a key such as "constructor" is only a key.
import { INCLUDED_KIT_ADDED } from "./included-pack-order";
import type { KitAbout } from "./kit-browse";
import { knownAudience } from "@ziffr/pack/audience";
import { knownPackTags } from "@ziffr/pack/pack-tag";
import { readOverview } from "@ziffr/pack/comes-from";
import { CONTAINS, knownContains, packContains, packWorksWith } from "@ziffr/pack/classify";
import { kitTermsOf, CONFIRM_TERMS, shownTerms, type ShownTerms } from "./kit-lock";
import { hierarchyKit, NO_HIERARCHIES } from "./hierarchy-kit-hook";
import { isDescribedDeckTemplate } from "@ziffr/pack/described-deck-template";
import { createHash } from "node:crypto";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { refuseInDemo } from "./demo";
import { Forbidden, type Actor, Refused } from "./actor";
import { audit } from "./audit-log";
import { canonical } from "./api-submissions";
import { checkPack, type Pack, type PackPartnerLink } from "./pack";
import { describePlaces, packPlaces, readPlaces, type PackPeople, type PackPlaces } from "./pack-places";
import { dashboardTemplateFromFile, templateSlots } from "./dashboard-template-file";
import { deckTemplateFromFile } from "./deck-template-file";
import { widgetTemplateFromFile } from "./widget-template-file";
import { workflowTemplateFromFile } from "./workflow-template-file";
import { themeFromFile } from "./theme-file";
import { packLogoAddress } from "./brand-logo";
import { helpOf, type PackHelp } from "./installed-pack-guides";
import { keptOverview, type KeptOverview } from "@ziffr/pack/comes-from";
import { cleanLogo, logoRatio, PACK_LOGO_MAX_BYTES } from "@ziffr/pack/logo";
import { checkViewDesignValue, type ViewDesign } from "./view-design";
import { packOtherNames } from "./pack-other-names";
import { tagNamesOf, TAGS_PER_ENTRY } from "./tag-names";
import { recipesLeftOutWords, withoutRecipesWhereNotIncluded } from "./pack-recipes-left-out";
import { designWithRecipe } from "./design-files";
import type { PackSampleEntry } from "./pack-sample";
import { madeUpPackId } from "./practice-relations";
import { MAX_WORKSPACE_DESIGNS } from "./view-designs";
import { MAX_APP_LOOKS } from "./app-look-choice";
import { packLooks } from "./pack-stored-looks";
import type { AppLook } from "./app-look";
import type { DashboardTemplateBody, DeckTemplateBody, Slot, ThemeSlides, ThemeTokens, WidgetTemplate, WorkflowTemplateBody } from "./types";

/** One item of a Pack as the Packs page lists it before installing, already in the form it would be stored in, so its
 * Preview draws exactly what installing adds (with Sample Data, never a Workspace's values). */
export type PackPreviewItem =
  | { kind: "metric"; key: string; name: string; /** The short words the Pack's author gave it. */ otherNames: string[]; description: string; /** How it is calculated, as the Pack says it. */ calculationNote: string; period: string; unit: string; derived: boolean; /** A Total, which is a Derived Metric that adds up one entry of every line of a Repeat. */ total?: boolean; /** The Kit starts it hidden from lists, which the person is told before adding it. */ hidden?: boolean }
  | { kind: "dashboard"; key: string; name: string; description: string; slots: Slot[]; body: DashboardTemplateBody }
  | { kind: "widget"; key: string; name: string; description: string; slots: Slot[]; view: WidgetTemplate["view"]; body: WidgetTemplate["body"]; w: number; h: number }
  | { kind: "deck"; key: string; name: string; description: string; slots: Slot[]; slides: number; /** Ziffr makes its slides, so it needs no slide editor (spec 0069). */ made: boolean }
  | { kind: "workflow"; key: string; name: string; description: string; body: WorkflowTemplateBody }
  | { kind: "view"; key: string; name: string; description: string; body: ViewDesign }
  | { kind: "theme"; key: string; name: string; tokens: ThemeTokens; /** The Theme comes with the Pack's logo (`"logo": "pack"`). */ logo: boolean }
  | { kind: "look"; key: string; name: string; /** Null when it is left out. */ look: AppLook | null; /** Why installing leaves it out. */ skipped?: string };

/** What a person sees of a Pack before installing it: its manifest, every item, and what to know first. */
export type PackPreview = {
  /** Why the Pack\'s Hierarchies cannot be set up here, or null when they can; absent when it brings none. */
  hierarchiesNote?: string | null;
  /** Why its Analysis Recipes, and what draws them, would be left out here; absent where they are included. */
  recipesNote?: string | null;
  manifest: Omit<Pack, "contents" | "partner_links"> & { partner_links?: (Omit<PackPartnerLink, "url"> & { url?: string })[] };
  items: PackPreviewItem[];
  /** What the Pack brings and where its numbers come from (comes-from.ts), worked out from the checked file. */
  overview: KeptOverview;
  /** What the Sample Data of its Dashboard Templates' Previews is made from (pack-sample.ts): the Pack's own entries,
   * so a Preview shows its Metrics by their names. */
  /** What its Sample Data is made from; `pack` is the id only for a signed `ziffr/` Pack (`madeUpPackId`). */
  sample: { pack: string | null; metrics: PackSampleEntry[] };
  /** Its Positions, Repeats and proposed Shares in words (spec 0058), or null when it has none. */
  people: PackPeople | null;
  /** The Pack's logo, checked again and written out as Ziffr keeps it (a data address), or null. It is drawn only in an
   * `img` on a white ground (spec 0039); the file is not installed yet, so it has no address of its own. */
  logo: string | null;
  /** The file came from outside the Marketplace: shown as UNSIGNED_WARNING, and installing asks to confirm it. */
  unsigned: boolean;
  /** Where the file came from, so the page says who vouches for it. */
  source: PackOrigin["source"];
  /** The Marketplace's Signed Statement says a moderator looked at this version. */
  reviewed: boolean;
  /** The address of the Marketplace's report form for this Pack and version; only a Marketplace Pack's Preview has one. */
  report?: string | null;
  /** Texts that address an AI assistant, by where they are, for a person to read before installing. */
  assistantTexts: { path: string; text: string }[];
  /** The price and trial to confirm before installing; only a priced file has them. */
  terms?: ShownTerms;
  /** Why this person cannot install it here, or null: a Pack with Themes needs an Owner, an installed Pack is not
   * installed twice. */
  blocked: string | null;
};

/** What reading a Pack file gives: its Preview, or every problem found, with its line. */
export type PackRead = { ok: true; preview: PackPreview } | { ok: false; problems: { path: string; line: number | null; message: string }[] };

// A person who manages the Workspace, not a program: Access Keys and Feeds install nothing.
/** Refuses anyone but a person who is an Owner or Admin of a Workspace that is not the demo. */
export function assertManages(actor: Actor) {
  if ((actor as { key?: unknown }).key) throw new Forbidden();
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins install Starter Kits.");
  // The demo installs nothing; refused before a file is read or fetched, so an anonymous visitor makes no work.
  refuseInDemo(actor);
}

/** Whether this person may add a Pack, by `assertManages`' own rule: for offering it, never instead of the check. */
export function mayAddPack(actor: Actor): boolean {
  try {
    assertManages(actor);
    return true;
  } catch (e) {
    if (e instanceof Forbidden) return false;
    throw e;
  }
}

/** The hash of an item as installed: of what is stored, with its fields in a fixed order, so an unchanged copy hashes
 * the same and a changed one does not (updating, #276). */
export const itemHash = (stored: unknown) => createHash("sha256").update(canonical(stored)).digest("hex");

/** The Pack's logo as it may be stored: checked here again, whatever the file or an earlier check says, and written out
 * as `cleanLogo` serializes it (an SVG is re-serialized from what was parsed). Null when the Pack has none; throws when
 * it has one that is not a logo Ziffr keeps, so nothing hostile is ever stored. Security: spec 0039. */
export function packLogoOf(pack: Pick<Pack, "logo">): string | null {
  if (pack.logo === undefined) return null;
  const clean = cleanLogo(pack.logo, PACK_LOGO_MAX_BYTES);
  if (!clean) throw new Error("The Starter Kit's logo is not a picture Ziffr keeps; nothing was added.");
  return clean;
}

/** The Pack's logo for showing, or null when it has none or none that passes (never throws). */
export function safeLogo(pack: Pick<Pack, "logo">): string | null {
  try { return packLogoOf(pack); } catch { return null; }
}

/** What is hashed of a Theme (spec 0039): its name, tokens and slide settings, with the logo as the word "pack" where it
 * is exactly the Pack's logo, "other" where it is any other, and nothing where there is none. So a Theme whose logo the
 * Workspace set, replaced or removed counts as changed, and an update keeps it as it is. A Theme without a logo hashes
 * as it always did. */
export function themeHashInput(name: unknown, tokens: unknown, slides: Record<string, unknown> | null, packLogo: string | null): unknown {
  const own = slides ?? {};
  const isPack = packLogo !== null && own.logo === packLogo;
  const has = typeof own.logo === "string" && own.logo !== "";
  return { name, tokens, slides: { ...own, logo: isPack ? "pack" : has ? "other" : null, logo_ratio: isPack ? logoRatio(packLogo) : 3 } };
}

/** How many slides a deck from this template starts with: one that lists Slide Types gets “About these slides” too. */
const deckSlideCount = (body: DeckTemplateBody) => (body.made ? body.made.slides.length + (body.made.about === false ? 0 : 1) : body.slides.length);

/** Every item of a checked Pack as it would be stored, in the order of its kinds. View Designs, and Analysis Recipes
 * as View Designs that draw them (the Workspace keeps recipes inside designs), are checked again as they are stored. */
export function storedItems(pack: Pack) {
  const c = pack.contents;
  const designs = new Map<string, ViewDesign>((c.views ?? []).map((v) => [v.key, v.design]));
  const recipeDesigns = (c.analyses ?? []).map((a) => ({ key: a.key, body: designWithRecipe(a.recipe) }));
  for (const d of recipeDesigns) if (!checkViewDesignValue(d.body).ok) throw new Error(`The Analysis Recipe “${d.key}” cannot be drawn as a View Design.`);
  const catalog = (c.metrics ?? []).map(({ key, metric: m, total }) => {
    const row = {
      category: m.category ?? pack.name, name: m.name, description: m.description ?? "", unit: m.unit ?? "", unit_position: m.unitPosition ?? "after",
      format: m.valueFormat ?? "number", decimals: m.decimals ?? 0, period: m.period, submission_rule: m.submissionRule ?? "overwrite", polarity: m.polarity,
      target_min: m.targetMin ?? null, target_max: m.targetMax ?? null, sources: m.formula ? [] : (m.sources ?? ["web_form", "mail", "slack", "teams", "telegram", "whatsapp", "api"]),
      aggregation: m.aggregation, industries: m.industries ?? null, segments: m.segments ?? null, formula: m.formula ?? null,
      // An Allowed range is the author's suggestion (spec 0107): only an entry that suggests one has the fields, so no earlier
      // hash changes. It lives on the entry; nothing turns it into a Metric's range while the range is off for people.
      ...(m.allowedMin !== undefined || m.allowedMax !== undefined ? { allowed_min: m.allowedMin ?? null, allowed_max: m.allowedMax ?? null } : {}),
      // Only an entry that brings Tags has the field, so the hash of every entry installed before Tags existed stays what it was.
      ...(m.tags?.length ? { tags: tagNamesOf(m.tags, TAGS_PER_ENTRY) } : {}),
      // Likewise only a Total has this one. It takes no values, so it has no Sources either.
      ...(total ? { total: total.parts ? { parts: total.parts, targets: total.targets } : { of: total.of, targets: total.targets }, sources: [] } : {}),
      // The same for a Calculation Note (spec 0060): only an entry that brings one has the field.
      ...(m.calculationNote ? { calculation_note: m.calculationNote } : {}),
      // When to ask for a note (spec 0064), the setting only: only an entry that says other than the default has the field.
      ...(m.askForNote && m.askForNote !== "always" ? { ask_note: m.askForNote } : {}),
      // Hidden from lists (spec 0119): only an entry that says so has the field, so no earlier hash changes.
      ...(m.hidden === true ? { hidden_from_lists: true } : {}),
      // A Rating (spec 0122): only a Rating entry has the fields, so no earlier hash changes.
      ...(m.kind === "rating" ? { kind: "rating", scale: m.scale } : {}),
      // And for Other Names (#2507): only an entry the author gave some has the field, so no earlier hash changes.
      ...(m.otherNames?.length ? { other_names: packOtherNames(m.otherNames, m.name) } : {}),
    };
    return { key, ...row, hash: itemHash(row) };
  });
  // `own` is what a kind keeps beyond the others, hashed with the rest: a Widget Template's view and size.
  const template = (kind: "dashboard" | "deck" | "workflow" | "widget", key: string, name: string, description: string, slots: Slot[], body: unknown, extra: Record<string, unknown> = {}, own: Partial<Pick<WidgetTemplate, "view" | "w" | "h">> = {}) => {
    const row = { kind, name, description, slots, body, ...own };
    return { key, ...row, ...extra, hash: itemHash(row) };
  };
  const templates = [
    ...(c.dashboards ?? []).map(({ key, template: t }) => { const made = dashboardTemplateFromFile(t, designs); return template("dashboard", key, t.name, t.description ?? "", made.slots, made.body); }),
    ...(c.decks ?? []).map(({ key, template: t }) => {
      // A template that lists Slide Types is kept as its file: a deck is described from it when it is made (spec 0069).
      const body: DeckTemplateBody = isDescribedDeckTemplate(t) ? { slides: [], themeId: null, made: t } : deckTemplateFromFile(t, designs, null);
      return template("deck", key, t.name, t.description ?? "", templateSlots(t.slots), body, t.theme ? { theme_key: t.theme } : {});
    }),
    ...(c.workflows ?? []).map(({ key, template: t }) => template("workflow", key, t.name, t.description ?? "", [], workflowTemplateFromFile(t))),
    ...(c.widgets ?? []).map(({ key, template: t }) => {
      const made = widgetTemplateFromFile(t, designs);
      // The checks have held every design a widget names to this Pack.
      if (!made) throw new Error(`The widget “${key}” names a View Design this Starter Kit does not hold.`);
      return template("widget", key, t.name, t.description ?? "", made.slots, made.body, {}, { view: made.view, w: made.w, h: made.h });
    }),
  ];
  const views = [...(c.views ?? []).map((v) => ({ key: v.key, body: v.design })), ...recipeDesigns].map(({ key, body }) => ({ key, name: body.name, body, hash: itemHash({ name: body.name, body }) }));
  const packLogo = packLogoOf(pack);
  const themes = (c.themes ?? []).map(({ key, theme }) => { const t = themeFromFile(theme, packLogo); return { key, name: t.name, tokens: t.tokens, slides: t.slides as ThemeSlides, hash: itemHash(themeHashInput(t.name, t.tokens, t.slides as unknown as Record<string, unknown>, packLogo)) }; });
  const looks = packLooks(pack).looks.map((l) => ({ ...l, hash: itemHash({ name: l.name, look: l.look }) }));
  return { catalog, templates, views, themes, looks };
}

/** The keys of every item a Pack adds, so an update can tell what the Workspace removed since. */
export const itemKeys = (stored: ReturnType<typeof storedItems>) => [...stored.catalog, ...stored.templates, ...stored.views, ...stored.themes, ...stored.looks].map((x) => x.key);

/** The most a Workspace holds from Packs: installs, its own Metric Catalog entries, and templates of any kind. */
export const PACK_CAPS = { installs: 25, entries: 1000, templates: 1000 } as const;

/** Why this actor cannot install this Pack in their Workspace, or null. */
async function blockedFor(actor: Actor, pack: Pack): Promise<string | null> {
  if ((pack.contents.themes?.length ?? 0) > 0 && actor.role !== "owner") return "This Starter Kit holds Themes, and only Owners change Themes: an Owner installs it.";
  const { data } = await db().from("pack_installs").select("version").eq("workspace_id", actor.workspaceId).eq("pack_id", pack.id).maybeSingle();
  // A Workspace holds at most so many Packs and so many rows from them, so a taken-over Admin cannot fill the database.
  const [installs, entries, templates] = await Promise.all([
    db().from("pack_installs").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId),
    db().from("catalog_metrics").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId),
    db().from("team_templates").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId),
  ]);
  if (!data && (installs.count ?? 0) >= PACK_CAPS.installs) return `A Workspace keeps at most ${PACK_CAPS.installs} Starter Kits; uninstall one first.`;
  const adds = (k: "metrics" | "dashboards" | "decks" | "workflows" | "widgets") => pack.contents[k]?.length ?? 0;
  if ((entries.count ?? 0) + adds("metrics") > PACK_CAPS.entries) return `A Workspace keeps at most ${PACK_CAPS.entries} Metric Catalog entries from Starter Kits; uninstall a Starter Kit first.`;
  if ((templates.count ?? 0) + adds("dashboards") + adds("decks") + adds("workflows") + adds("widgets") > PACK_CAPS.templates) return `A Workspace keeps at most ${PACK_CAPS.templates} templates; delete some first.`;
  if (data) return `${pack.name} ${data.version} is installed already. Updating an installed Starter Kit comes in a later version of Ziffr.`;
  const views = (pack.contents.views?.length ?? 0) + (pack.contents.analyses?.length ?? 0);
  if (views) {
    const { count } = await db().from("view_designs").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId);
    if ((count ?? 0) + views > MAX_WORKSPACE_DESIGNS) return `A Workspace keeps at most ${MAX_WORKSPACE_DESIGNS} View Designs; this Starter Kit adds ${views}. Remove some first.`;
  }
  return null;
}

/** A Pack's manifest: everything but its contents. */
export const manifestOf = (p: Pack): Omit<Pack, "contents"> => {
  const { contents: _c, ...m } = p; // eslint-disable-line @typescript-eslint/no-unused-vars
  return m;
};

/** The manifest a Preview carries. It goes to a browser, so it holds no logo (checked and sent on its own) and no
 * address of a Partner Link that opens only after unlock. */
export const browserManifestOf = (p: Pack): PackPreview["manifest"] => {
  const { partner_links: links, logo: _l, ...m } = manifestOf(p); // eslint-disable-line @typescript-eslint/no-unused-vars
  return { ...m, ...(links ? { partner_links: links.map(({ url, ...l }) => (l.opens === "trial" ? { ...l, url } : l)) } : {}) };
};

// The database keeps at most 262,144 bytes of a manifest, counted as it writes JSON, which is longer than here.
const MANIFEST_ROOM = 240_000;

/** The places of a checked Pack (spec 0058), marked with the Workflow Templates as `storedItems` stores them. */
function placesOf(pack: Pack, stored: ReturnType<typeof storedItems>["templates"]): PackPlaces | null {
  const bodies = new Map(stored.filter((t) => t.kind === "workflow").map((t) => [t.key, (t.body as WorkflowTemplateBody).steps]));
  return packPlaces(pack, (key) => itemHash(bodies.get(key)));
}

/** A checked Pack's Metric Catalog entries as its Preview's Sample Data reads them. */
function sampleEntries(pack: Pack, stored: ReturnType<typeof storedItems>): PackSampleEntry[] {
  const repeats = new Map((pack.repeats ?? []).map((r) => [r.key, r.name]));
  const per = new Map((pack.contents.metrics ?? []).map((m) => [m.key, m.per]));
  return stored.catalog.map((e) => ({
    key: e.key, name: e.name, period: e.period, aggregation: e.aggregation, unit: e.unit, unit_position: e.unit_position, format: e.format, decimals: e.decimals, polarity: e.polarity,
    target_min: e.target_min, target_max: e.target_max, ...("kind" in e && e.kind === "rating" ? { kind: "rating" as const, scale: e.scale as PackSampleEntry["scale"] } : {}), formula: e.formula, total: "total" in e ? (e.total as PackSampleEntry["total"]) ?? null : null, repeat: repeats.get(per.get(e.key) ?? "") ?? null,
  }));
}

/** What there is to say of a Pack's people, or null: a Pack may keep places for the numbers its set-up asks alone. */
const saying = (people: PackPeople) => (people.positions.length || people.repeats.length || people.shares.length ? people : null);

/** A checked Pack's Positions, Repeats and proposed Shares in words, as its Preview shows them, or null. */
export function previewPeople(pack: Pack, stored: ReturnType<typeof storedItems> = storedItems(pack)) {
  const places = placesOf(pack, stored.templates);
  const names = new Map([
    ...(pack.contents.metrics ?? []).map(({ key, metric }): [string, string] => [`metric ${key}`, metric.name]),
    ...stored.templates.map((t): [string, string] => [`${t.kind} ${t.key}`, t.name]),
  ]);
  return places && saying(describePlaces(places, {
    name: (kind, key) => names.get(`${kind} ${key}`) ?? null,
    steps: (w) => (stored.templates.find((t) => t.kind === "workflow" && t.key === w.key)?.body as WorkflowTemplateBody | undefined)?.steps ?? null,
  }));
}

/** The manifest an install keeps, with the logo checked again; what a /3 Pack's set-up says (`setUp`); as `places`,
 * what Set up and the Packs page read of its Positions, Repeats and the numbers asked; the Pack Guide, which Help
 * shows; and the overview of what the Pack brings and where its numbers come from, which Help and Set up show (spec
 * 0058). Where all of it would not fit, the overview is left out first and then the guide, so that the Pack still
 * installs. Credit is left out: nothing reads it from an install yet. */
export const installManifest = (p: Pack, stored: ReturnType<typeof storedItems> = storedItems(p)): Omit<Pack, "contents" | "positions" | "repeats" | "basedOn"> & { places?: PackPlaces; overview?: KeptOverview } => {
  const { positions: _p, repeats: _r, basedOn: _b, guide, ...m } = manifestOf(p); // eslint-disable-line @typescript-eslint/no-unused-vars
  const places = placesOf(p, stored.templates);
  const bare = { ...m, ...(p.logo === undefined ? {} : { logo: packLogoOf(p)! }), ...(places ? { places } : {}) };
  const guided = guide === undefined ? bare : { ...bare, guide };
  const whole = { ...guided, overview: keptOverview(p) };
  return [whole, guided].find((x) => new TextEncoder().encode(JSON.stringify(x)).length <= MANIFEST_ROOM) ?? bare;
};

/** Where a Pack's file came from: an upload (never signed here), the Marketplace with its signature checked (`reviewed`
 * when its statement says a moderator looked), or Ziffr's own Packs that come with this release (`signed`: they are
 * part of Ziffr's code, checked in CI like it). */
export type PackOrigin = { source: "upload" | "marketplace" | "included"; signed: boolean; reviewed?: boolean };

/** installManifest, with whether a moderator looked, which only the app adds, from a Signed Statement (a file with a
 * field of that name is refused by the checks). */
export const keptManifest = (p: Pack, origin: PackOrigin, stored?: ReturnType<typeof storedItems>) => {
  const terms = kitTermsOf(p);
  return { ...installManifest(p, stored), contains: packContains(p), ...(origin.reviewed === true ? { reviewed: true } : {}), ...(terms ? { kit_terms: terms } : {}) };
};

const UPLOAD: PackOrigin = { source: "upload", signed: false };

/** Reads an uploaded Pack file for its Preview (Owners and Admins): checked in full here, whatever the browser did.
 * Nothing is written. An uploaded file carries no Marketplace signature here, so it is always shown as unsigned. */
export async function readPackFile(actor: Actor, text: string): Promise<PackRead> {
  return previewPack(actor, text, UPLOAD);
}

/** A Pack's Preview, for a file from `origin` (the Marketplace module checks a signature before it calls this). */
export async function previewPack(actor: Actor, text: string, origin: PackOrigin): Promise<PackRead> {
  assertManages(actor);
  const res = checkPack(typeof text === "string" ? text : "");
  if (!res.ok) return res;
  return { ok: true, preview: await previewOfChecked(actor, res, origin) };
}

/** The Preview of a file that passed the checks, for a caller that has already refused who may not read it. */
export async function previewOfChecked(actor: Actor, res: Extract<ReturnType<typeof checkPack>, { ok: true }>, origin: PackOrigin): Promise<PackPreview> {
  const { pack } = res;
  const stored = storedItems(pack);
  const by = <T extends { key: string }>(xs: T[]) => new Map(xs.map((x) => [x.key, x]));
  const [views, templates] = [by(stored.views), by(stored.templates)];
  const items: PackPreviewItem[] = [
    ...(pack.contents.metrics ?? []).map(({ key, metric: m, total }): PackPreviewItem => ({ kind: "metric", key, name: m.name, otherNames: m.otherNames ?? [], hidden: m.hidden === true, description: m.description ?? "", calculationNote: m.calculationNote ?? "", period: m.period, unit: m.unit ?? "", derived: m.formula !== undefined || Boolean(total), ...(total ? { total: true } : {}) })),
    ...(pack.contents.dashboards ?? []).map(({ key }): PackPreviewItem => { const t = templates.get(key)!; return { kind: "dashboard", key, name: t.name, description: t.description, slots: t.slots, body: t.body as DashboardTemplateBody }; }),
    ...(pack.contents.widgets ?? []).map(({ key }): PackPreviewItem => { const t = templates.get(key) as (typeof stored.templates)[number] & Pick<WidgetTemplate, "view" | "body" | "w" | "h">; return { kind: "widget", key, name: t.name, description: t.description, slots: t.slots, view: t.view, body: t.body, w: t.w, h: t.h }; }),
    ...(pack.contents.decks ?? []).map(({ key }): PackPreviewItem => { const t = templates.get(key)!; return { kind: "deck", key, name: t.name, description: t.description, slots: t.slots, slides: deckSlideCount(t.body as DeckTemplateBody), made: Boolean((t.body as DeckTemplateBody).made) }; }),
    ...(pack.contents.workflows ?? []).map(({ key }): PackPreviewItem => { const t = templates.get(key)!; return { kind: "workflow", key, name: t.name, description: t.description, body: t.body as WorkflowTemplateBody }; }),
    ...[...(pack.contents.views ?? []), ...(pack.contents.analyses ?? [])].map(({ key }): PackPreviewItem => { const v = views.get(key)!; return { kind: "view", key, name: v.name, description: v.body.description ?? "", body: v.body }; }),
    ...stored.themes.map((t): PackPreviewItem => ({ kind: "theme", key: t.key, name: t.name, tokens: t.tokens, logo: Boolean(t.slides.logo) })),
    ...(await previewLooks(actor, pack)),
  ];
  const people = previewPeople(pack, stored);
  const terms = await shownTerms(actor.workspaceId, pack);
  return { ...(terms ? { terms } : {}), manifest: browserManifestOf(pack), items, overview: keptOverview(pack), sample: { pack: madeUpPackId(pack.id, origin.signed), metrics: sampleEntries(pack, stored) }, people, logo: safeLogo(pack), unsigned: !origin.signed, source: origin.source, reviewed: origin.reviewed === true, assistantTexts: res.assistantTexts.map(({ path, text: t }) => ({ path, text: t })), blocked: await blockedFor(actor, pack),
    // Said before installing: the Hierarchies stay out where the Workspace cannot have them; the rest installs.
    ...(pack.hierarchies?.length ? { hierarchiesNote: (hierarchyKit() ? await hierarchyKit()!.refusal(actor) : NO_HIERARCHIES) } : {}),
    ...(pack.contents.analyses?.length && (await recipesLeftOutWords(actor)) ? { recipesNote: await recipesLeftOutWords(actor) } : {}) };
}

/** Why a look that does not fit is left out. */
export const noRoomForLook = `the Workspace keeps at most ${MAX_APP_LOOKS} App Looks; delete one on the Appearance page first`;

/** A Pack's looks as its Preview lists them: those left out say why, the ones past the room left included. */
async function previewLooks(actor: Actor, pack: Pack): Promise<PackPreviewItem[]> {
  const { looks, refused } = packLooks(pack);
  if (!looks.length && !refused.length) return [];
  const { count } = await db().from("app_looks").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId);
  const room = Math.max(0, MAX_APP_LOOKS - (count ?? 0));
  return [
    ...looks.map((l, i): PackPreviewItem => ({ kind: "look", key: l.key, name: l.name, look: l.look, ...(i < room ? {} : { skipped: noRoomForLook }) })),
    ...refused.map((l): PackPreviewItem => ({ kind: "look", key: l.key, name: l.name, look: null, skipped: l.reason })),
  ];
}

/** The looks an install or update left out, by name, with the reason: those that fail the checks and those with no room. */
export function looksLeftOut(pack: Pack, full: unknown): { name: string; reason: string }[] {
  const keys = new Set(Array.isArray(full) ? full : []);
  const { looks, refused } = packLooks(pack);
  return [...refused.map(({ name, reason }) => ({ name, reason })), ...looks.filter((l) => keys.has(l.key)).map((l) => ({ name: l.name, reason: noRoomForLook }))];
}

/** Installs an uploaded Pack file (Owners and Admins; Owners for one with Themes; never in the demo), after the person
 * confirmed the file did not come from the Marketplace, and, when it has any, that they read its texts aimed at
 * assistants. Checked again in full here. One database step: the Pack is installed whole or not at all. Audited. */
export async function installPackFile(actor: Actor, text: string, confirmed: { unsigned: boolean; assistantTexts: boolean; terms?: string }, report?: LooksReport): Promise<number> {
  return installPack(actor, text, UPLOAD, confirmed, report);
}

/** Told the App Looks an install left out, by name with the reason (none: an empty list). */
export type LooksReport = (lost: { name: string; reason: string }[]) => void;

/** Installs a Pack's file from `origin`: an unsigned one only after the person confirmed it; texts aimed at assistants
 * only after they were read. Everything else as for an upload. */
export async function installPack(actor: Actor, text: string, origin: PackOrigin, confirmed: { unsigned: boolean; assistantTexts: boolean; terms?: string }, report?: LooksReport): Promise<number> {
  const done = await installPackReport(actor, text, origin, confirmed);
  report?.(done.looksLeftOut);
  return done.id;
}

/** `installPack`, and with the id the names of the Analysis Recipes left out because the plan has none (spec 0116: a Starter Kit's
 * Recipes are not installed without `analysis_recipes`; the rest of the Pack is, and the person is told which were left out). */
export async function installPackReport(actor: Actor, text: string, origin: PackOrigin, confirmed: { unsigned: boolean; assistantTexts: boolean; terms?: string }): Promise<{ id: number; leftOut: string[]; looksLeftOut: { name: string; reason: string }[] }> {
  assertManages(actor);
  const res = checkPack(typeof text === "string" ? text : "");
  if (!res.ok) throw new Error(`The Starter Kit cannot be installed: ${res.problems[0].path ? `${res.problems[0].path} ` : ""}${res.problems[0].message}`);
  const { pack } = res;
  // A borrowed made-up Admin adds no saved look, by any way (app-look-choice.ts).
  if (pack.contents.looks?.length) await assertNotMadeUp(actor, "change the Workspace's App Looks");
  if (!origin.signed && !confirmed?.unsigned) throw new Error("Confirm that you install a file the Marketplace did not check.");
  if (res.assistantTexts.length && !confirmed.assistantTexts) throw new Error("Confirm that you read the texts aimed at assistants first.");
  // Here, so that no way of installing (upload, offer, Marketplace) starts a trial unseen.
  const terms = await shownTerms(actor.workspaceId, pack);
  if (terms && confirmed?.terms !== terms.mark) throw new Refused(CONFIRM_TERMS);
  const blocked = await blockedFor(actor, pack);
  if (blocked) throw new Forbidden(blocked);
  const whole = storedItems(pack);
  // Without Recipes in the plan the Pack's Analysis Recipes are left out (not refused whole): the manifest and keys follow what is kept.
  // Also a View Design of the Pack that draws a Recipe, and a template that holds one in its design, is left out (not only the `analyses` list).
  const { stored, leftOut } = await withoutRecipesWhereNotIncluded(actor, whole);
  const { data, error } = await db().rpc("install_pack_with_looks", {
    p_workspace: actor.workspaceId,
    p_by: actor.personId,
    p_install: { pack_id: pack.id, version: pack.version, license: pack.license, source: origin.source, signed: origin.signed, manifest: keptManifest(pack, origin, stored), item_keys: itemKeys(stored) },
    p_catalog: stored.catalog,
    p_templates: stored.templates,
    p_designs: stored.views,
    p_themes: stored.themes,
    p_looks: stored.looks,
  });
  // A Pack installed in the meantime breaks the unique install; anything else (a name its Workspace has already, the
  // View Design limit) leaves nothing behind either, and says no more than that.
  if (error || data === null) {
    const twice = error?.code === "23505" && /pack_installs_workspace_id_pack_id_key/.test(error.message ?? "");
    const named = error?.code === "23505" && /catalog_metrics_workspace_name_key/.test(error.message ?? "");
    throw new Error(twice ? `${pack.name} is installed already.` : named ? "This Workspace's Metric Catalog has an entry of the same name as one of this Starter Kit's already; nothing was added." : "The Starter Kit could not be installed; nothing was added.");
  }
  const made = data as { id: number; full: string[] };
  const id = Number(made.id);
  const lost = looksLeftOut(pack, made.full);
  await audit(actor, { kind: "pack.installed", object: { type: "pack", id, name: pack.name }, details: { pack: pack.id, version: pack.version, source: origin.source, signed: origin.signed, ...(leftOut.length ? { recipes_left_out: leftOut } : {}), ...(lost.length ? { looks_left_out: lost.map((l) => l.name) } : {}), ...(pack.logo === undefined ? {} : { logo: true, themes_with_logo: stored.themes.filter((t) => t.slides.logo).length }) } });
  return { id, leftOut, looksLeftOut: lost };
}

/** One installed Pack as the Packs page lists it, with what it added that is still marked as from it. */
export type InstalledPack = {
  id: number; packId: string; name: string; version: string; license: string; author: string; summary: string;
  source: PackOrigin["source"]; signed: boolean; /** Installed from the Marketplace as a version a moderator looked at. */ reviewed: boolean; installedAt: string; installedBy: string | null;
  listing: { homepage?: string; support?: string };
  /** The tags of the installed file (spec 0072), cleaned; an uploaded file's words are untrusted. */
  tags: string[];
  /** The address of its logo on this site (signed-in people of the Workspace only), or null. */
  logo: string | null;
  /** What Help has of it (installed-pack-guides.ts): its guide, only where its numbers come from, or nothing. */
  help: PackHelp;
  added: { kind: "metric" | "dashboard" | "widget" | "deck" | "workflow" | "view" | "theme" | "look"; name: string }[];
  /** The spreadsheets its numbers can be sent from, each with a connect page of its own. */
  sheets?: ("google" | "excel")[];
  /** Its Positions, Repeats and proposed Shares in words (spec 0058), of the items it still has, or null. */
  people: PackPeople | null;
  /** The Repeats a line can be added to, as something of them was set up here: for Owners and Admins only. */
  addable: { repeat: string; name: string }[];
  /** What the Starter Kits page filters and sorts it by (spec 0140). */
  about: KitAbout;
};

const CONTAINS_OF_ADDED = { metric: "metrics", dashboard: "dashboards", widget: "widgets", deck: "decks", workflow: "workflows", view: "views", theme: "themes", look: "looks" } as const;

// An install keeps the manifest without its contents, so what it holds is what was noted at install, or for an older
// install what it added. Who it is from comes from where Ziffr got the file, never from the file's own words: an
// uploaded file that calls itself ziffr/… is not Ziffr's.
function installedAbout(r: { pack_id: unknown; source: unknown; signed: unknown; manifest: unknown; from_partner: unknown }, added: InstalledPack["added"]): KitAbout {
  const m = r.manifest as { audience?: unknown; price?: unknown; feeds?: Pack["feeds"]; hierarchies?: unknown[]; contains?: unknown; overview?: unknown };
  const author = r.from_partner ? "partner" : r.source === "included" || (r.signed && String(r.pack_id).startsWith("ziffr/")) ? "ziffr" : "community";
  const noted = knownContains(m.contains);
  const seen = new Set<string>(added.map((a) => CONTAINS_OF_ADDED[a.kind]));
  if (m.feeds?.length) seen.add("feeds");
  if (m.hierarchies?.length) seen.add("hierarchies");
  const metrics = (readOverview(m.overview)?.numbers ?? []).map((n) => ({ key: n.key, comesFrom: { system: n.system } }));
  const audience = knownAudience(m.audience);
  return {
    author, priced: !!m.price, ...(audience ? { audience } : {}),
    worksWith: packWorksWith({ contents: { metrics } as Pack["contents"], feeds: m.feeds }),
    contains: noted.length ? noted : CONTAINS.filter((k) => seen.has(k)),
    ...(author === "ziffr" && INCLUDED_KIT_ADDED[String(r.pack_id)] ? { published: INCLUDED_KIT_ADDED[String(r.pack_id)] } : {}),
  };
}

/** The Workspace's installed Packs and what each added, for everyone in it but Guests (spec 0030: Members see them).
 * Only names and kinds of what was added: the items themselves are in the Workspace's own lists. */
export async function listInstalledPacks(actor: Actor): Promise<InstalledPack[]> {
  if ((actor as { key?: unknown }).key || actor.role === "guest") return [];
  const ws = actor.workspaceId;
  const { data } = await db().from("pack_installs").select("id, pack_id, version, license, source, signed, manifest, from_partner, installed_by, installed_at").eq("workspace_id", ws).order("installed_at");
  if (!data?.length) return [];
  const ids = data.map((r) => r.id as number);
  // Only an install with Positions needs the steps of its Workflow Templates; other templates' bodies can be large.
  const withPlaces = data.filter((r) => (r.manifest as { places?: unknown } | null)?.places).map((r) => r.id as number);
  const [cat, tpl, des, thm, flows, lks] = await Promise.all([
    db().from("catalog_metrics").select("name, pack_install_id, pack_key").eq("workspace_id", ws).in("pack_install_id", ids),
    db().from("team_templates").select("kind, name, pack_install_id, pack_key").eq("workspace_id", ws).in("pack_install_id", ids),
    db().from("view_designs").select("name, pack_install_id").eq("workspace_id", ws).in("pack_install_id", ids),
    db().from("themes").select("name, pack_install_id").eq("workspace_id", ws).in("pack_install_id", ids),
    withPlaces.length ? db().from("team_templates").select("pack_install_id, pack_key, body").eq("workspace_id", ws).eq("kind", "workflow").in("pack_install_id", withPlaces) : Promise.resolve({ data: [] }),
    db().from("app_looks").select("name, pack_install_id").eq("workspace_id", ws).in("pack_install_id", ids),
  ]);
  const added = new Map<number, InstalledPack["added"]>(ids.map((i) => [i, []]));
  const add = (rows: { name: unknown; pack_install_id: unknown; kind?: unknown }[] | null, kind: (r: { kind?: unknown }) => InstalledPack["added"][number]["kind"]) => {
    for (const r of rows ?? []) added.get(Number(r.pack_install_id))?.push({ kind: kind(r), name: String(r.name) });
  };
  add(cat.data, () => "metric");
  add(tpl.data, (r) => r.kind as "dashboard" | "widget" | "deck" | "workflow");
  add(des.data, () => "view");
  add(thm.data, () => "theme");
  add(lks.data, () => "look");
  // What each install still has, by install, kind and key: its Positions are said of these.
  const kept = new Map<string, { name: string }>();
  const bodies = new Map<string, unknown>();
  const at = (install: unknown, kind: string, key: string) => `${Number(install)} ${kind} ${key}`;
  for (const c of cat.data ?? []) kept.set(at(c.pack_install_id, "metric", String(c.pack_key)), { name: String(c.name) });
  for (const t of tpl.data ?? []) kept.set(at(t.pack_install_id, String(t.kind), String(t.pack_key)), { name: String(t.name) });
  for (const t of flows.data ?? []) bodies.set(at(t.pack_install_id, "workflow", String(t.pack_key)), t.body);
  const peopleOfInstall = (id: number, raw: unknown) => {
    const places = readPlaces(raw);
    return places && saying(describePlaces(places, {
      name: (kind, key) => kept.get(at(id, kind, key))?.name ?? null,
      steps: (w) => {
        const steps = (bodies.get(at(id, "workflow", w.key)) as WorkflowTemplateBody | undefined)?.steps;
        return steps && itemHash(steps) === w.mark ? steps : null;
      },
    }));
  };
  // Which Repeats have lines recorded: only those who set up are told.
  const listedRepeats = new Set<string>();
  if (withPlaces.length && (actor.role === "owner" || actor.role === "admin")) {
    const { data: lines } = await db().from("pack_setup_lines").select("repeat_key, pack_setups!inner(install_id)").eq("workspace_id", ws).in("pack_setups.install_id", withPlaces);
    for (const l of (lines ?? []) as unknown as { repeat_key: string; pack_setups: { install_id: number } }[]) listedRepeats.add(`${l.pack_setups.install_id} ${l.repeat_key}`);
  }
  return data.map((r) => {
    const m = r.manifest as Omit<Pack, "contents"> & { places?: unknown; reviewed?: unknown };
    return {
      id: Number(r.id), packId: String(r.pack_id), name: m.name, version: String(r.version), license: String(r.license), author: m.author?.name ?? "", summary: m.summary ?? "",
      source: r.source as PackOrigin["source"], signed: Boolean(r.signed), reviewed: r.source === "marketplace" && m.reviewed === true, installedAt: String(r.installed_at), installedBy: (r.installed_by as string | null) ?? null,
      listing: m.listing ?? {}, tags: knownPackTags(m.tags), logo: packLogoAddress(ws, Number(r.id), (r.manifest as { logo?: unknown } | null)?.logo), help: helpOf(r.manifest), added: added.get(Number(r.id)) ?? [],
      people: peopleOfInstall(Number(r.id), m.places),
      about: installedAbout(r, added.get(Number(r.id)) ?? []),
      sheets: ([["google-sheets", "google"], ["excel", "excel"]] as const).flatMap(([template, tool]) => ((r.manifest as { feeds?: { template?: unknown }[] } | null)?.feeds ?? []).some((f) => f?.template === template) ? [tool] : []),
      addable: (readPlaces(m.places)?.repeats ?? []).filter((x) => listedRepeats.has(`${Number(r.id)} ${x.key}`)).map((x) => ({ repeat: x.key, name: x.name })),
    };
  });
}
