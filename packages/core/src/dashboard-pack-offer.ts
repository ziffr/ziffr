// The Packs the New dashboard window offers (spec 0072; GLOSSARY: Pack, Dashboard, Marketplace, Sample Data). Where the
// Marketplace connection is on, they come from the same search as on the Packs page, and the window learns which of
// them make a dashboard from their card drawings (marketplace-drawings.ts): nothing here fetches a Pack's file. Where
// it is off, they are those of Ziffr's own Packs that make a dashboard, drawn from the bundled files.
// A Pack with Themes that the Workspace has not got is offered to an Owner only (`offersPack`).
// Security: Owners and Admins only, never an Access Key, never the demo (they alone add a Pack). What goes to the
// browser is a Pack's public words, its drawing and whether this Workspace has it; nothing else of a Workspace.
import type { Actor } from "./actor";
import { DASHBOARD_PACKS, offersPack } from "./dashboard-pack-limits";
import { db } from "./db";
import { bundledPacks, recommendedPacks } from "./included-packs";
import { findPacks, marketplaceOn, type MarketplaceListing } from "./marketplace";
import { cardDrawing, type PackCardDrawing } from "./marketplace-drawings";
import { assertManages } from "./packs";

/** One Pack as the window offers it. */
export type DashboardPackCard = {
  id: string; version: string; name: string;
  /** The listing's longer sentence, where it has one, and its summary. */
  description: string | null; summary: string;
  /** Who made a community Pack; null for one of Ziffr's own. */
  author: string | null; newCreator: boolean;
  /** This Workspace has the Pack. */
  installed: boolean;
};

/** The window's offer: Ziffr's own Packs with their drawings, or the Marketplace's, whose drawings are asked for next. */
export type DashboardPackOffer =
  | { from: "included"; packs: (DashboardPackCard & { drawing: PackCardDrawing })[] }
  | { from: "marketplace"; reachable: boolean; /** This person is an Owner (`offersPack`). */ owner: boolean; packs: DashboardPackCard[] };

// What the Workspace has already goes last, and the order is kept otherwise.
const newFirst = <T extends { installed: boolean }>(packs: T[]) => [...packs.filter((p) => !p.installed), ...packs.filter((p) => p.installed)];

async function listed(actor: Actor): Promise<DashboardPackOffer> {
  const found = await findPacks(actor, "");
  const owner = actor.role === "owner";
  if (!found.reachable) return { from: "marketplace", reachable: false, owner, packs: [] };
  const { data, error } = await db().from("pack_installs").select("pack_id").eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The Starter Kits could not be read.");
  const mine = new Set((data ?? []).map((r) => String(r.pack_id)));
  // Suggested for this Workspace first, as on the Packs page.
  const first = found.suggested.flatMap((s) => found.packs.filter((p) => p.id === s.id));
  const ordered = [...first, ...found.packs.filter((p) => !first.includes(p))];
  const card = (l: MarketplaceListing): DashboardPackCard => ({
    id: l.id, version: l.version, name: l.name, description: l.description ?? null, summary: l.summary,
    author: l.id.startsWith("ziffr/") ? null : l.author, newCreator: !l.id.startsWith("ziffr/") && l.newCreator === true,
    installed: mine.has(l.id),
  });
  return { from: "marketplace", reachable: true, owner, packs: newFirst(ordered.map(card)).slice(0, DASHBOARD_PACKS.lookedAt) };
}

// Ranked for this Workspace as First Steps ranks them.
async function included(actor: Actor): Promise<DashboardPackOffer> {
  const bundle = bundledPacks();
  const making = (await recommendedPacks(actor)).filter((p) =>
    offersPack({ dashboard: Boolean(bundle.get(p.id)?.pack.contents.dashboards?.length), needsOwner: p.needsOwner, installed: p.installed }, actor.role === "owner"));
  return {
    from: "included",
    packs: newFirst(making).slice(0, DASHBOARD_PACKS.shown).map((p) => {
      const { pack } = bundle.get(p.id)!;
      return { id: p.id, version: pack.version, name: p.name, description: null, summary: p.summary, author: null, newCreator: false, installed: p.installed, drawing: cardDrawing(pack) };
    }),
  };
}

/** The Packs the New dashboard window offers this person (Owners and Admins); nothing is written. */
export async function dashboardPackOffer(actor: Actor): Promise<DashboardPackOffer> {
  assertManages(actor);
  return (await marketplaceOn()) ? listed(actor) : included(actor);
}
