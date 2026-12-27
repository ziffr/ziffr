"use server";
// Themes (GLOSSARY: Theme): thin calls into the core. Owners and admins change them; dashboard editors and deck
// editors pick one.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { attemptAsVisitor } from "@/lib/demo-write";
import * as themes from "@ziffr/core/workspace-themes";
import { setDashboardFontSet as coreSetDashboardFontSet, setDashboardTheme as coreSetDashboardTheme } from "@ziffr/core/dashboards";
import { setDeckFontSet as coreSetDeckFontSet } from "@ziffr/core/decks";
import { STANDARD_THEMES } from "@ziffr/core/standard-themes";
import type { ThemeSlides, ThemeTokens } from "@ziffr/core/types";

const done = () => revalidatePath("/", "layout");
const themeId = (v: number | null) => (v === null ? null : Number(v));

/** Saves a Theme. */
export async function saveTheme(id: number, name: string, tokens: ThemeTokens, slides: ThemeSlides) {
  return attemptAsVisitor("theme-actions:saveTheme", async () => {
    await themes.saveTheme(await currentActor(), Number(id), String(name ?? ""), tokens, slides);
    done();
  });
}

/** Changes only a Theme's logo, so nothing else saved meanwhile is overwritten. */
export async function saveThemeLogo(id: number, logo: string | null, logoRatio: number | null) {
  return attemptAsVisitor("theme-actions:saveThemeLogo", async () => {
    await themes.saveThemeLogo(await currentActor(), Number(id), logo === null ? null : String(logo), logoRatio === null ? null : Number(logoRatio));
    done();
  });
}

/** A new theme starts as a copy of another. */
export async function duplicateTheme(fromId: number) {
  return attemptAsVisitor("theme-actions:duplicateTheme", async () => {
    const id = await themes.duplicateTheme(await currentActor(), Number(fromId));
    done();
    return id;
  });
}

/** Adds one of Ziffr's standard Themes to the Workspace as a Theme of its own; with `reuse` (the Theme picker), one
 * the Workspace has already is answered instead of a second copy. */
export async function addStandardTheme(key: string, reuse?: boolean) {
  return attemptAsVisitor("theme-actions:addStandardTheme", async () => {
    const id = await themes.addStandardTheme(await currentActor(), String(key ?? ""), { reuse: reuse === true });
    done();
    return id;
  });
}

/** A new App Content: a copy of Ziffr's standard one, named "New look". */
export async function newTheme() {
  return attemptAsVisitor("theme-actions:newTheme", async () => {
    const id = await themes.addStandardTheme(await currentActor(), STANDARD_THEMES[0].key, { asNew: true });
    done();
    return id;
  });
}

/** Adds a Theme from a Theme file's text; the core checks the file again, and answers the problems with their lines. */
export async function importTheme(text: string) {
  return attempt(async () => {
    const res = await themes.importTheme(await currentActor(), String(text ?? ""));
    if (res.ok) done();
    return res;
  });
}

/** Deletes a Theme (not the default). */
export async function deleteTheme(id: number) {
  return attemptAsVisitor("theme-actions:deleteTheme", async () => {
    await themes.deleteTheme(await currentActor(), Number(id));
    done();
  });
}

/** Whose logo the Theme shows, when it is a Pack's: asked before it becomes the team default. */
export async function themeLogoSource(id: number) {
  return attempt(async () => themes.themeLogoSource(await currentActor(), Number(id)));
}

/** Makes a Theme the team default. */
export async function setDefaultTheme(id: number) {
  return attempt(async () => {
    await themes.setDefaultTheme(await currentActor(), Number(id));
    done();
  });
}

/** The team default Font Set; null: each Theme's own fonts. The core takes only a listed key. */
export async function setDefaultFontSet(key: string | null) {
  return attempt(async () => {
    await themes.setDefaultFontSet(await currentActor(), key);
    done();
  });
}

/** null: follow the team default. */
export async function setDashboardTheme(dashboardId: number, id: number | null) {
  return attemptAsVisitor("theme-actions:setDashboardTheme", async () => {
    await coreSetDashboardTheme(await currentActor(), Number(dashboardId), themeId(id));
    done();
  });
}

/** null: no pick of its own, so the team default Font Set or the Theme's fonts. The core takes only a listed key. */
export async function setDashboardFontSet(dashboardId: number, key: string | null) {
  return attemptAsVisitor("theme-actions:setDashboardFontSet", async () => {
    await coreSetDashboardFontSet(await currentActor(), Number(dashboardId), key);
    done();
  });
}

/** The deck's own pick of a Font Set, as `setDashboardFontSet`. */
export async function setDeckFontSet(deckId: number, key: string | null) {
  return attemptAsVisitor("theme-actions:setDeckFontSet", async () => {
    await coreSetDeckFontSet(await currentActor(), Number(deckId), key);
    done();
  });
}
