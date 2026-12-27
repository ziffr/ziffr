/**
 * The trial and lock of a priced Starter Kit (GLOSSARY: Kit Trial, Locked Kit, Unlock Code; spec 0006). A priced kit
 * has a trial; after its last open day, without a code that holds, nothing the kit made can be changed and its
 * Dashboards, Decks and Workflows are closed. Reading its numbers, exporting them, removing the kit and entering a
 * code stay open. What a customer made outside the kit is not touched; a free kit never locks.
 * The database refuses every write (triggers, error ZF423); this module says it in words and closes the reading.
 * Security: price words and Partner Links are a publisher's input, shown as plain text; a link's address is never
 * sent to a browser unless it is open in the kit's present state.
 */
import { createHash } from "node:crypto";
import type { Pack, PackPartnerLink } from "@ziffr/pack";
import { Refused } from "./actor";
import { db } from "./db";
import { workspaceToday } from "./workspace-clock";
import { memoised, settingsChanged } from "./workspace-row";

/** The things a kit makes that the lock holds. */
export type KitThing = "metric" | "dashboard" | "deck" | "workflow";

/** What is said wherever a locked kit refuses something. */
export const KIT_LOCKED = "This belongs to a Starter Kit that is locked: its trial or unlock code has ended. Your numbers are kept and can be exported. An Owner or Admin can enter an unlock code under Starter Kits.";

/** A Kit Price in words, or null for a free kit. */
export function priceText(price: Pack["price"]): string | null {
  if (!price) return null;
  if (price === "on_request") return "Price on request";
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: price.currency });
  const amount = money.format(price.amount / 10 ** money.resolvedOptions().maximumFractionDigits!);
  return price.per === "once" ? `${amount} once` : `${amount} per ${price.per}`;
}

/** Starts the Kit Trial of a priced kit in the Workspaces it was installed into; does nothing for a free kit. An
 * Organisation that had the trial of this kit before gets no new one. */
export async function startKitTrial(workspaceIds: string[], pack: Pack): Promise<void> {
  const t = kitTermsOf(pack);
  if (!t) return;
  const { error } = await db().rpc("kit_terms_start", {
    p_workspaces: workspaceIds, p_pack: pack.id, p_name: t.name, p_price: t.price_text,
    p_description: t.price_description, p_links: t.links, p_days: t.days,
  });
  if (error) throw new Error("The trial could not be started.");
  settingsChanged();
}

/** The terms a priced Starter Kit is installed under, or null for a free one. Kept in the install's manifest, where the database takes them up in the same transaction. */
export function kitTermsOf(pack: Pack) {
  const price = priceText(pack.price);
  if (!price) return null;
  const links = (pack.partner_links ?? []).map((l) => ({ title: l.title, description: l.description ?? "", url: l.url, opens: l.opens === "trial" ? "trial" : "unlock" }));
  return { name: pack.name, price_text: price, price_description: pack.price_description ?? "", links, days: pack.trial_days ?? 30 };
}

/** The terms of a priced kit as a person is shown them, read from the file itself. `mark` is what they confirm: the
 * server installs or updates a priced kit only against the mark of the very terms in the file it then has. */
export type ShownTerms = { price: string; priceDescription: string; trialDays: number; mark: string;
  /** Where the Organisation had this kit's trial before: its last open day ("infinity": unlocked without an end). */
  had?: { lastDay: string; ended: boolean } };

/** The terms to show and confirm for a file, or undefined for a free one. */
export function shownTermsOf(pack: Pack, had?: ShownTerms["had"]): ShownTerms | undefined {
  const t = kitTermsOf(pack);
  if (!t) return undefined;
  const mark = createHash("sha256").update(JSON.stringify([t.price_text, t.price_description, t.days, ...(had ? [had.lastDay, had.ended] : [])])).digest("hex");
  return { price: t.price_text, priceDescription: t.price_description, trialDays: t.days, mark, ...(had ? { had } : {}) };
}

/** `shownTermsOf` with the trial as it really stands: an install or update starts no new one where the Workspace (its
 * terms, `own`) or its Organisation had it before. */
export async function shownTerms(workspaceId: string, pack: Pack, own = true): Promise<ShownTerms | undefined> {
  if (!pack.price) return undefined;
  const failed = "The Starter Kits' terms could not be read.";
  let last: string | undefined;
  if (own) {
    const { data, error } = await db().from("kit_terms").select("open_until").eq("workspace_id", workspaceId).eq("pack_id", pack.id).maybeSingle();
    if (error) throw new Error(failed);
    last = data?.open_until as string | undefined;
  }
  if (!last) {
    const org = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle();
    if (org.error) throw new Error(failed);
    if (org.data?.organisation_id) {
      const { data, error } = await db().from("kit_trials").select("trial_last_day").eq("organisation_id", org.data.organisation_id).eq("pack_id", pack.id).maybeSingle();
      if (error) throw new Error(failed);
      last = data?.trial_last_day as string | undefined;
    }
  }
  return shownTermsOf(pack, last ? { lastDay: last, ended: last !== "infinity" && last < (await workspaceToday(workspaceId)) } : undefined);
}

/** Said when a priced kit is installed or updated without its terms confirmed. */
export const CONFIRM_TERMS = "This Starter Kit has a price. Confirm its price and free trial first.";

type TermsRow = { pack_id: string; name: string; price_text: string; price_description: string; links: PackPartnerLink[]; trial_last_day: string; open_until: string; unlocked: boolean };

async function terms(workspaceId: string): Promise<{ today: string; rows: TermsRow[] }> {
  const { data, error } = await db().from("kit_terms").select("pack_id, name, price_text, price_description, links, trial_last_day, open_until, unlocked").eq("workspace_id", workspaceId).order("pack_id");
  if (error) throw new Error("The Starter Kits' terms could not be read.");
  return { rows: (data ?? []) as TermsRow[], today: data?.length ? await workspaceToday(workspaceId) : "" };
}

// Once per request: every read of values asks.
const readTerms = memoised("kit-terms", terms);

const isLocked = (r: TermsRow, today: string) => r.open_until !== "infinity" && r.open_until < today;

/** The ids a locked kit holds in this Workspace, by kind; all empty without a locked kit (one query then). Read once
 * per request; a job that loops reads it once and passes it on. The sets are shared: callers do not change them. */
export const lockedKitThings = memoised("kit-locked", readLockedKitThings);

async function readLockedKitThings(workspaceId: string): Promise<Record<KitThing, Set<number>>> {
  const out: Record<KitThing, Set<number>> = { metric: new Set(), dashboard: new Set(), deck: new Set(), workflow: new Set() };
  const { rows, today } = await readTerms(workspaceId);
  const locked = rows.filter((r) => isLocked(r, today)).map((r) => r.pack_id);
  if (!locked.length) return out;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("kit_objects").select("kind, object_id").eq("workspace_id", workspaceId).in("pack_id", locked).order("kind").order("object_id").range(from, from + 999);
    if (error) throw new Error("The Starter Kits' terms could not be read.");
    for (const o of data ?? []) out[o.kind as KitThing].add(Number(o.object_id));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

/** What a locked kit's Metrics hold is shown nowhere (only data export reads it): these rows without theirs. */
export async function withoutLocked<T>(workspaceId: string, rows: T[], metricId: (row: T) => number): Promise<T[]> {
  if (!rows.length) return rows;
  const locked = (await lockedKitThings(workspaceId)).metric;
  return locked.size ? rows.filter((r) => !locked.has(Number(metricId(r)))) : rows;
}

/** Refuses in words when a locked kit holds this thing. */
export async function assertKitOpen(workspaceId: string, kind: KitThing, id: number): Promise<void> {
  if ((await lockedKitThings(workspaceId))[kind].has(Number(id))) throw new Refused(KIT_LOCKED);
}

/** The words for a write the database refused because of the lock, or null for any other error. */
export function kitLockRefusal(error: { code?: string } | null | undefined): Refused | null {
  return error?.code === "ZF423" ? new Refused(KIT_LOCKED) : null;
}

/** A Starter Kit with a price, as this Workspace stands with it. */
export type KitStanding = {
  packId: string; name: string; price: string; priceDescription: string;
  state: "trial" | "unlocked" | "locked";
  /** The days it stays open, today included; null when locked or unlocked without an end date. */
  daysLeft: number | null;
  /** Partner Links that are open now; a locked kit has none. */
  links: { title: string; description: string; url: string }[];
};

/** The priced Starter Kits of a Workspace with their trial or lock, for every Member: words and open links only. */
export async function kitStandings(actor: { workspaceId: string }): Promise<KitStanding[]> {
  const { rows, today } = await terms(actor.workspaceId);
  return rows.map((r) => {
    const locked = isLocked(r, today);
    const state = locked ? "locked" : r.unlocked ? "unlocked" : "trial";
    return {
      packId: r.pack_id, name: r.name, price: r.price_text, priceDescription: r.price_description, state,
      daysLeft: locked || r.open_until === "infinity" ? null : Math.round((Date.parse(r.open_until) - Date.parse(today)) / 86_400_000) + 1,
      // Only web addresses: a publisher could otherwise put a script behind a link.
      links: locked ? [] : r.links.filter((l) => /^https?:\/\//i.test(l.url) && (state === "unlocked" || l.opens === "trial")).map((l) => ({ title: l.title, description: l.description, url: l.url })),
    };
  });
}

/** Keeps the Workspaces of a kit open to the day a verified Unlock Code holds to ("infinity" without an end), never
 * shorter than their trial. Called only by ee/kit-unlock after it checked the code. */
export async function openKit(workspaceIds: string[], packId: string, until: string): Promise<void> {
  const failed = "The Starter Kit could not be unlocked.";
  const { data, error } = await db().from("kit_terms").select("workspace_id, trial_last_day").in("workspace_id", workspaceIds).eq("pack_id", packId);
  if (error) throw new Error(failed);
  for (const r of data ?? []) {
    const last = until === "infinity" || until > r.trial_last_day ? until : (r.trial_last_day as string);
    const write = await db().from("kit_terms").update({ open_until: last, unlocked: true }).eq("workspace_id", r.workspace_id).eq("pack_id", packId);
    if (write.error) throw new Error(failed);
  }
  settingsChanged();
}

/** A copy of a kit's Metric or Workflow counts as the kit's: it locks with it. Checks nobody: the caller has. */
export async function markKitCopy(kind: "metric" | "workflow", fromId: number, toId: number): Promise<void> {
  const { error } = await db().rpc("kit_object_copy", { p_kind: kind, p_from: fromId, p_to: toId });
  if (error) throw new Error("The copy could not be made.");
}
