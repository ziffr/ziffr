// Pack Draft (GLOSSARY: Pack, Offered Metric, Offer, Beyond members): the check that a draft's items made from an offered number still may leave the
// members. An item added while its Offer had Beyond members on stays in the draft's file, which carries no mark, so the Offers are asked again from the
// thing it was taken from whenever the draft is downloaded, previewed for publishing or handed over: switched off or withdrawn since, the draft is refused
// until the item is taken out. Nothing is read from the file itself, and the answer names no Offer, Metric or Workspace.
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { OFFERS_STAY_MESSAGE } from "./template-offered";
import { dashboardAsTemplate, deckAsTemplate } from "./templates";
import { draftWidgetRow, type PackWidgetSource } from "./pack-draft-widgets";
import { seenMetrics } from "./pack-export";
import type { PackDraft } from "./pack-drafts";

async function stillTheirs(actor: Actor, kind: "dashboard" | "deck", id: number): Promise<boolean> {
  const { data } = await db().from(kind === "deck" ? "decks" : "dashboards").select("owner_id").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  return !!data && (data as { owner_id: string }).owner_id === actor.personId;
}

/** The keys of the draft's items whose Offers no longer reach beyond the members. Items taken from something gone, or no longer the actor's, are not this check's to judge. */
export async function itemsWithOffersGone(actor: Actor, draft: PackDraft): Promise<string[]> {
  const refs = Object.entries(draft.takenFrom).flatMap(([key, from]) => {
    const [kind, id] = String(from).split(":");
    return ["dashboard", "deck", "widget", "saved-widget"].includes(kind) && Number.isSafeInteger(Number(id)) ? [{ key, kind, id: Number(id) }] : [];
  });
  if (!refs.length) return [];
  let seen: Awaited<ReturnType<typeof seenMetrics>> | undefined;
  const gone: string[] = [];
  for (const r of refs) {
    try {
      if (r.kind === "dashboard") await dashboardAsTemplate(actor, r.id, [], { forPack: true });
      else if (r.kind === "deck") await deckAsTemplate(actor, { deckId: r.id, forPack: true });
      else await draftWidgetRow(actor, r.kind as PackWidgetSource, r.id, (seen ??= await seenMetrics(actor)));
    } catch (e) {
      if (e instanceof Refused && e.message === OFFERS_STAY_MESSAGE) gone.push(r.key);
      // A withdrawn Offer is a Forbidden from the build: when the Dashboard or Deck itself is still the actor's, that is what stopped it.
      else if (e instanceof Forbidden && (r.kind === "dashboard" || r.kind === "deck") && (await stillTheirs(actor, r.kind, r.id))) gone.push(r.key);
      else if (!(e instanceof Forbidden || e instanceof Refused)) throw e;
    }
  }
  return gone;
}

/** Refuses a draft that holds an item whose Offers no longer reach beyond the members, before its file leaves the server. */
export async function assertDraftOffersStay(actor: Actor, draft: PackDraft): Promise<void> {
  if ((await itemsWithOffersGone(actor, draft)).length) throw new Refused("This Pack Draft holds an item made from numbers that are for the members of this Workspace only. Take that item out, then try again.");
}
