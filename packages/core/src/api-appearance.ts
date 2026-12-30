// Themes and View Designs for programs (spec 0142; GLOSSARY: Theme, View Design, Access Key): a key reads them with
// dashboards:read and writes them with workspace:write, as its creator and through the functions the screens use, so only
// an Owner or Admin changes them. One is matched by its name and changed in place, never copied. A Theme travels as its
// Theme file, which holds no picture: a changed Theme keeps its logo and background image, which are read and written
// beside the file. An assistant, or any key that is not a program's, is kept from the Theme's footer and pictures (what a
// Theme puts into mail, public forms and decks besides colours and fonts) and may only add View Designs: they have no Versions, so a changed one could not be got back.
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { auditedAsActor, audit } from "./audit-log";
import { db } from "./db";
import { checkThemeFile, plain, themeFromFile, themeToFile, type ThemeFile } from "./theme-file";
import { cleanLogo } from "./theme-look";
import { cleanSlides } from "./theme-tokens";
import { logoRatio } from "@ziffr/pack/logo";
import { addViewDesign, changeViewDesign, listViewDesigns } from "./view-designs";
import { importTheme, saveTheme } from "./workspace-themes";
import { withVersionNote } from "./versions";
import type { Problem } from "./json-check";
import type { ThemeSlides, ThemeTokens } from "./types";

/** How the call came in: `assistant` says an assistant made it (the remote MCP Server), whatever kind of key it holds. */
export type AppearanceCall = { assistant?: boolean };

/** Whether the call is an assistant's: said to be one, or a key that is not a program's. The kind is read from the key's
 * own row, and a missing or unreadable row counts as an assistant's. */
export async function isAssistants(actor: KeyActor, call: AppearanceCall): Promise<boolean> {
  const { data } = await db().from("access_keys").select("kind").eq("id", Number(actor.key.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  return Boolean(call.assistant) || data?.kind !== "program";
}

/** A Theme as programs read it. */
export type ApiTheme = { id: number; name: string; default: boolean; file: ThemeFile };

/** A View Design as programs read it: `file` is what was added. */
export type ApiViewDesign = { id: number; name: string; file: Record<string, unknown> };

/** What writing one did. */
export type Written = { id: number; created: boolean };

type StoredTheme = { id: number; name: string; tokens: ThemeTokens; slides: ThemeSlides | null; is_default: boolean };

async function themes(ws: string): Promise<StoredTheme[]> {
  const { data, error } = await db().from("themes").select("id, name, tokens, slides, is_default").eq("workspace_id", ws).order("id");
  if (error) throw new Error("The Themes could not be read.");
  return (data ?? []) as StoredTheme[];
}

/** The one of that name, ignoring case and outer spaces; refused where several have it. */
export const sameName = <T extends { name: string }>(list: T[], name: string): T | undefined => {
  const found = list.filter((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (found.length > 1) throw new Refused("Several have that name; rename one in Ziffr first.");
  return found[0];
};

const refused = (problems: Problem[]) => new Refused(problems.slice(0, 5).map((p) => `${p.path ? `${p.path}: ` : ""}${p.message}`).join(" "));

/** The person behind a key, for reading a look: never a Guest, as the screens' pickers. */
function reader(actor: KeyActor): Actor {
  assertScope(actor, "dashboards:read");
  const creator = creatorOf(actor);
  if (creator.role === "guest") throw new Forbidden("The key's creator's role may not read these.");
  return creator;
}

/** The Workspace's Themes (scope dashboards:read). */
export async function listThemesWithKey(actor: KeyActor): Promise<ApiTheme[]> {
  const creator = reader(actor);
  return (await themes(creator.workspaceId)).map((t) => ({ id: Number(t.id), name: t.name, default: Boolean(t.is_default), file: themeToFile(t.name, t.tokens, t.slides) }));
}

/** Changes the Theme with the file's name, or adds it (scope workspace:write; Owners and Admins). */
export async function saveThemeWithKey(actor: KeyActor, file: unknown, call: AppearanceCall = {}): Promise<Written> {
  assertScope(actor, "workspace:write");
  const creator = creatorOf(actor);
  if (creator.role !== "owner" && creator.role !== "admin") throw new Forbidden("Only Owners and Admins change Themes.");
  const text = JSON.stringify(file ?? null);
  const res = checkThemeFile(text);
  if (!res.ok) throw refused(res.problems);
  const next = themeFromFile(res.value);
  const stored = sameName(await themes(creator.workspaceId), next.name);
  const kept = String((stored?.slides as Partial<ThemeSlides> | null)?.footer ?? "");
  // The stored footer may be sent back as the Theme file gives it; any other is refused, before anything is saved.
  const restricted = await isAssistants(actor, call);
  if (restricted && next.slides.footer && next.slides.footer !== kept && next.slides.footer !== plain(kept, 120)) throw new Refused("An assistant does not set or change a Theme's footer: it goes into mail, public forms and decks. Leave it as it is, or change it in Ziffr.");
  return auditedAsActor(actor, () => withVersionNote("Changed through the API", async () => {
    if (!stored) {
      const made = await importTheme(creator, text);
      if (!made.ok) throw refused(made.problems);
      return { id: made.id, created: true };
    }
    const was = (stored.slides ?? {}) as Partial<ThemeSlides>;
    // The file holds no picture, and leaves out a footer that is not plain text: what is stored stays.
    const footer = restricted ? kept : next.slides.footer || (was.footer && plain(was.footer, 120) === null ? was.footer : "");
    await saveTheme(creator, Number(stored.id), next.name, next.tokens, { ...next.slides, footer, logo: was.logo ?? null, logo_ratio: was.logo_ratio ?? next.slides.logo_ratio, background_image: was.background_image ?? null });
    await audit(creator, { kind: "theme.changed", object: { type: "theme", id: Number(stored.id), name: next.name } });
    return { id: Number(stored.id), created: false };
  }));
}

/** A Theme's logo and background picture as data URLs; null where it has none. */
export type ApiThemePictures = { id: number; logo: string | null; background: string | null };

const picturesOf = (t: StoredTheme): ApiThemePictures => {
  // Only what the screens would draw leaves: a stored value that is no sound picture reads as none.
  const slides = cleanSlides((t.slides ?? {}) as ThemeSlides);
  return { id: Number(t.id), logo: slides.logo, background: slides.background_image };
};

const themeById = async (ws: string, id: number) => (await themes(ws)).find((t) => Number(t.id) === id) ?? null;

/** One Theme's pictures (scope dashboards:read); null when the Workspace has no such Theme. */
export async function getThemePicturesWithKey(actor: KeyActor, id: number): Promise<ApiThemePictures | null> {
  const stored = await themeById(reader(actor).workspaceId, id);
  return stored && picturesOf(stored);
}

/** Sets, replaces or (with null) removes a Theme's logo and background picture (scope workspace:write; Owners and
 * Admins, a program's key only). What is left out stays; a picture the screens would not take is refused, not dropped. */
export async function saveThemePicturesWithKey(actor: KeyActor, id: number, pictures: { logo?: unknown; background?: unknown }, call: AppearanceCall = {}): Promise<ApiThemePictures> {
  assertScope(actor, "workspace:write");
  const creator = creatorOf(actor);
  if (creator.role !== "owner" && creator.role !== "admin") throw new Forbidden("Only Owners and Admins change Themes.");
  if (await isAssistants(actor, call)) throw new Refused("An assistant does not set or change a Theme's pictures: they go into mail, public forms and decks. Change them in Ziffr.");
  const stored = await themeById(creator.workspaceId, id);
  if (!stored) throw new Forbidden();
  const was = (stored.slides ?? {}) as ThemeSlides;
  const next = { ...was };
  const { logo, background } = pictures;
  if (logo === undefined && background === undefined) throw new Refused("Send a logo, a background or both.");
  if (logo !== undefined) {
    const clean = logo === null ? null : cleanLogo(logo);
    if (logo !== null && !clean) throw new Refused("That logo cannot be used: send a data URL of a PNG, JPEG or plain SVG, up to 256 KB and 512 pixels.");
    next.logo = clean;
    if (clean) next.logo_ratio = logoRatio(clean);
  }
  if (background !== undefined) {
    const clean = typeof background === "string" ? cleanSlides({ ...was, background_image: background }).background_image : null;
    if (background !== null && !clean) throw new Refused("That background cannot be used: send a data URL of a PNG, JPEG, WebP or plain SVG, up to 3 MB.");
    next.background_image = clean;
  }
  return auditedAsActor(actor, () => withVersionNote("Changed through the API", async () => {
    await saveTheme(creator, id, stored.name, stored.tokens, next);
    await audit(creator, { kind: "theme.changed", object: { type: "theme", id, name: stored.name } });
    return picturesOf({ ...stored, slides: next });
  }));
}

/** The Workspace's View Designs (scope dashboards:read). */
export async function listViewDesignsWithKey(actor: KeyActor): Promise<ApiViewDesign[]> {
  const creator = reader(actor);
  return (await listViewDesigns(creator)).map((d) => ({ id: d.id, name: d.name, file: d.body as unknown as Record<string, unknown> }));
}

/** Changes the View Design with the file's name, or adds it (scope workspace:write; Owners and Admins). A change answers
 * the file as it was (`previous`): a View Design has no Versions, so sending that back is the way to undo it. An assistant
 * changes one only when the call says `replace`, so that a name taken by chance overwrites nothing. Widgets already
 * drawn with it keep their copy. */
export async function saveViewDesignWithKey(actor: KeyActor, file: unknown, call: AppearanceCall & { replace?: boolean } = {}): Promise<Written & { previous?: Record<string, unknown> }> {
  assertScope(actor, "workspace:write");
  const creator = creatorOf(actor);
  if (creator.role !== "owner" && creator.role !== "admin") throw new Forbidden("Only Owners and Admins change View Designs.");
  const name = String((file as { name?: unknown } | null)?.name ?? "");
  const stored = sameName(await listViewDesigns(creator), name);
  if (stored && call.replace !== true && (await isAssistants(actor, call))) throw new Refused("A View Design with that name exists. Use another name, or, if the person wants that one changed, say replace.");
  return auditedAsActor(actor, async () => {
    const res = stored ? await changeViewDesign(creator, stored.id, JSON.stringify(file)) : await addViewDesign(creator, JSON.stringify(file ?? null));
    if (!res.ok) throw refused(res.problems);
    return { id: res.id, created: !stored, ...(stored ? { previous: stored.body as unknown as Record<string, unknown> } : {}) };
  });
}
