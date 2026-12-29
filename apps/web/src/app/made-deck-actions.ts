"use server";
// The deck page of a deck Ziffr makes (GLOSSARY: Deck, Deck Description; spec 0069): thin calls into the core, which
// checks who may change what. A browser sends changes only, never a whole description, and the core checks them again.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { DeckTooLong } from "@ziffr/core/deck-sections";
import { clearDeckAnswers, makeDeckAgain, makeDeckFromDashboard, saveMadeDeck } from "@ziffr/core/deck-write";
import { Refused } from "@ziffr/core/actor";
import { RevealNeedsConfirm } from "@ziffr/core/reveal-consent";
import { renameDeck, setDeckFooter, setDeckTheme } from "@ziffr/core/decks";

/** Saves the form's change: design, emphasis, show or hide, own headlines and answers. */
export async function saveMadeSlides(id: number, change: unknown, seen?: string) {
  return attempt(async () => {
    try {
      await saveMadeDeck(await currentActor(), Number(id), change as never, { seen: typeof seen === "string" ? seen : undefined });
    } catch (e) {
      // This form changes looks and words, never the Metrics a slide draws, so this should not happen; if it does, say so plainly (#2949).
      if (e instanceof RevealNeedsConfirm) throw new Refused("This change would show Metrics to people who cannot see them yet. Nothing was saved.");
      throw e;
    }
    revalidatePath(`/decks/${Number(id)}/slides`);
    return { ok: true as const };
  });
}

/** Empties the answers, for the next meeting. */
export async function clearMadeAnswers(id: number) {
  return attempt(async () => {
    await clearDeckAnswers(await currentActor(), Number(id));
    revalidatePath(`/decks/${Number(id)}/slides`);
    return { ok: true as const };
  });
}

/** Renames the deck. */
export async function renameMadeDeck(id: number, name: string) {
  return attempt(async () => {
    await renameDeck(await currentActor(), Number(id), String(name ?? ""));
    revalidatePath(`/decks/${Number(id)}/slides`);
    return { ok: true as const };
  });
}

/** The deck's own footer words; empty follows the Theme's. */
export async function footerOfMadeDeck(id: number, footer: string) {
  return attempt(async () => {
    await setDeckFooter(await currentActor(), Number(id), String(footer ?? "").trim() || null);
    revalidatePath(`/decks/${Number(id)}/slides`);
    return { ok: true as const };
  });
}

/** The deck's Theme; null follows the team's default. */
export async function themeOfMadeDeck(id: number, themeId: number | null) {
  return attempt(async () => {
    await setDeckTheme(await currentActor(), Number(id), themeId === null ? null : Number(themeId));
    revalidatePath(`/decks/${Number(id)}/slides`);
    return { ok: true as const };
  });
}

/** Makes a new deck from a dashboard's Metrics and opens it; a refusal is answered as words. */
export async function makeDeckFromDashboardForm(_previous: unknown, form: FormData) {
  const made = await attempt(async () => {
    try {
      return await makeDeckFromDashboard(await currentActor(), Number(form.get("dashboard")), { name: String(form.get("name") ?? "").trim() || undefined });
    } catch (e) {
      // This form lists no Sections; the dashboard's own window does.
      if (e instanceof DeckTooLong && e.sections.length) throw new Refused(`This deck would have ${e.slides} slides, which is too many. Open the dashboard and choose "Make a deck" there: you can leave Sections out.`);
      throw e;
    }
  });
  if (typeof made !== "number") return made;
  revalidatePath("/decks");
  redirect(`/decks/${made}/slides`);
}

/** "Make the slides again" on a deck made with the old editor: a new deck from its Metrics, opened; the core checks who may. */
export async function makeSlidesAgain(id: number) {
  const made = await attempt(async () => makeDeckAgain(await currentActor(), Number(id)));
  if (typeof made !== "number") return made;
  revalidatePath("/decks");
  redirect(`/decks/${made}/slides`);
}
