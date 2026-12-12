// Card pictures of Marketplace Packs (spec 0072, GLOSSARY: Marketplace, Pack, Preview, Sample Data). A listing holds
// no dashboard, so the Installation fetches the signed file of each Pack it shows and keeps what a card is drawn from.
// Security: the file passes the same checks as for a Preview (Signed Statement, revoked keys, Withdrawals, the whole
// Pack check) and anything that fails leaves a plain card. What is kept and sent is the Pack's own public words,
// templates and entries, the same for every Workspace: nothing of a Workspace is read into it, and only an Owner or
// Admin is answered, a kept drawing included. A browser names the Packs, so only a version a search here listed lately
// (marketplace-listed.ts) is fetched, and everything is bounded: Packs per call, fetches at once, waiting, and in an
// hour for one Workspace and for all (the Marketplace limits downloads per address), and what stays in memory.
import { marketplaceVersionPath } from "@ziffr/pack/marketplace";
import type { Actor } from "./actor";
import { marketplaceConfig, noLongerHeld, signedFile } from "./marketplace";
import { forgetListed, wasListed } from "./marketplace-listed";
import { checkPack, type Pack } from "./pack";
import { drawingOf, startFromPack, type PackStartDrawing } from "./pack-start";
import { assertManages } from "./packs";
import { settingsInEffect } from "./settings-in-effect";
import type { DashboardTemplateBody, DashboardTemplateWidget, Slot, TemplateId } from "./types";

/** The limits of fetching and keeping card pictures. The Marketplace allows 600 downloads an hour per address, which a
 * whole Installation shares, so drawings take at most half of them and leave the rest for Previews and installs. One
 * Workspace takes at most `fetchesAWorkspace` of those: a first visit with a full search of 50 Packs, and a few more. */
export const MARKETPLACE_DRAWINGS = {
  perCall: 8,
  atOnce: 4,
  waiting: 100,
  fetchesAnHour: 300,
  fetchesAWorkspace: 60,
  kept: 200,
  bytesEach: 64 * 1024,
  bytes: 4 * 1024 * 1024,
  keptMs: 60 * 60 * 1000,
  failedMs: 60 * 1000,
} as const;

/** What a Pack's card is drawn from: its set-up line, whether it makes a dashboard or holds Themes, and a small picture of its first
 * dashboard with the entries its Sample Data is made from. `picture` is null where the Pack has nothing to draw. */
export type PackCardDrawing = {
  line: string | null;
  /** The file holds a Dashboard Template: told here because a listing does not say what a Pack holds. */
  dashboard: boolean;
  /** The file holds a Theme, so only an Owner adds the Pack. */
  needsOwner: boolean;
  picture: { sample: PackStartDrawing["sample"]; slots: Slot[]; body: DashboardTemplateBody } | null;
};

/** The views that still read in a picture as small as a card's. */
const CARD_VIEWS: ReadonlySet<TemplateId> = new Set<TemplateId>(["number", "line", "bars", "gauge", "progress", "forecast", "running-total"]);

/** Up to two widgets side by side on four columns, each with one comparison under it. */
const laidOut = (widgets: DashboardTemplateWidget[]): DashboardTemplateBody => ({
  widgets: widgets.map((w, i) => ({ ...w, settings: { ...w.settings, compare: ["prev"], compareTarget: false }, x: i * (4 / widgets.length), y: 0, w: 4 / widgets.length, h: 4 })),
});

/** The card's picture of a Pack: the first two different widgets of its dashboard that read when small; for a Pack with
 * only a deck, a number and bars of the deck's first Slot. Null where there is neither. */
export function cardPicture({ sample, dashboard, deck }: PackStartDrawing): PackCardDrawing["picture"] {
  if (!sample.metrics.length) return null;
  if (dashboard) {
    const seen = new Set<string>();
    const pair = [...dashboard.body.widgets]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .filter((w) => {
        const shows = JSON.stringify([w.view, w.metricSlots]);
        return CARD_VIEWS.has(w.view) && w.metricSlots.length > 0 && !seen.has(shows) && Boolean(seen.add(shows));
      })
      .slice(0, 2);
    return pair.length ? { sample, slots: dashboard.slots, body: laidOut(pair) } : null;
  }
  if (!deck?.slots.length) return null;
  const of = (view: TemplateId): DashboardTemplateWidget => ({ view, metricSlots: [0], settings: {} as DashboardTemplateWidget["settings"], title: null, x: 0, y: 0, w: 2, h: 4 });
  return { sample, slots: deck.slots, body: laidOut([of("number"), of("bars")]) };
}

/** The card drawing of a checked Pack whose file may be believed (signed by the Marketplace, or bundled with Ziffr); a
 * picture too large to keep is left out. */
export function cardDrawing(pack: Pack): PackCardDrawing {
  const whole: PackCardDrawing = { line: pack.setUp?.line ?? null, dashboard: Boolean(pack.contents.dashboards?.length), needsOwner: Boolean(pack.contents.themes?.length), picture: cardPicture(drawingOf({ ...startFromPack(pack), signed: true })) };
  return Buffer.byteLength(JSON.stringify(whole)) > MARKETPLACE_DRAWINGS.bytesEach ? { ...whole, picture: null } : whole;
}

type Kept = { drawing: PackCardDrawing; packId: string; key: string; bytes: number; until: number };

const kept = new Map<string, Kept>();
const failed = new Map<string, number>();
const underWay = new Map<string, Promise<Kept | null>>();
const waiting: (() => void)[] = [];
let running = 0;
let bytes = 0;
// One hour's fetches, of all and by Workspace. Only an allowed fetch adds a Workspace, so it holds at most
// `fetchesAnHour` of them, and the whole of it starts afresh with the next hour.
const freshHour = (from: number) => ({ from, fetches: 0, by: new Map<string, number>() });
let hour = freshHour(0);

/** Forgets every kept drawing, listed version, failure and count; for tests. */
export function forgetMarketplaceDrawings(): void {
  kept.clear();
  failed.clear();
  underWay.clear();
  bytes = 0;
  hour = freshHour(0);
  forgetListed();
}

function drop(name: string): void {
  const had = kept.get(name);
  if (!had) return;
  bytes -= had.bytes;
  kept.delete(name);
}

// The one used longest ago goes first: a Map keeps the order of setting, and a read sets again.
function keep(name: string, entry: Kept): void {
  drop(name);
  kept.set(name, entry);
  bytes += entry.bytes;
  for (const oldest of kept.keys()) {
    if (kept.size <= MARKETPLACE_DRAWINGS.kept && bytes <= MARKETPLACE_DRAWINGS.bytes) break;
    drop(oldest);
  }
}

// Remembered apart from the drawings, so asking for Packs that do not exist never pushes a drawing out.
function remember(name: string): void {
  failed.delete(name);
  failed.set(name, Date.now() + MARKETPLACE_DRAWINGS.failedMs);
  if (failed.size > MARKETPLACE_DRAWINGS.kept) failed.delete(failed.keys().next().value!);
}

const queueFull = () => running >= MARKETPLACE_DRAWINGS.atOnce && waiting.length >= MARKETPLACE_DRAWINGS.waiting;

// Runs `work` when one of the few places is free. Asked only while the queue is not full.
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running < MARKETPLACE_DRAWINGS.atOnce) running++;
  else await new Promise<void>((go) => waiting.push(go));
  try {
    return await work();
  } finally {
    // The place passes straight to the next one waiting.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

// Counts one fetch against the Workspace that asks first, or refuses it.
function mayFetch(workspaceId: string): boolean {
  const now = Date.now();
  if (now - hour.from >= 60 * 60 * 1000) hour = freshHour(now);
  const own = hour.by.get(workspaceId) ?? 0;
  if (hour.fetches >= MARKETPLACE_DRAWINGS.fetchesAnHour || own >= MARKETPLACE_DRAWINGS.fetchesAWorkspace) return false;
  hour.fetches++;
  hour.by.set(workspaceId, own + 1);
  return true;
}

async function fetched(name: string, packId: string, version: string): Promise<Kept | null> {
  try {
    const { file, key } = await signedFile(packId, version);
    // `signedFile` held the signature, so a `ziffr/` Pack is drawn with its own made-up numbers (`madeUpPackId`).
    const checked = checkPack(file);
    if (!checked.ok) throw new Error("Not a Starter Kit Ziffr takes.");
    const drawing = cardDrawing(checked.pack);
    const entry: Kept = { drawing, packId, key, bytes: Buffer.byteLength(JSON.stringify(drawing)), until: Date.now() + MARKETPLACE_DRAWINGS.keptMs };
    keep(name, entry);
    return entry;
  } catch {
    // Why is not told: the card is plain, and opening the Pack says what is wrong.
    remember(name);
    return null;
  }
}

async function one(from: string, marketplace: string, workspaceId: string, asked: unknown): Promise<Kept | null> {
  const { packId, version } = (asked ?? {}) as { packId?: unknown; version?: unknown };
  // Only an id and a version that are ones get as far as a name in memory or a request.
  if (typeof packId !== "string" || typeof version !== "string" || !marketplaceVersionPath(packId, version)) return null;
  const name = `${from} ${packId}@${version}`;
  const had = kept.get(name);
  if (had && had.until > Date.now()) {
    keep(name, had);
    return had;
  }
  drop(name);
  if ((failed.get(name) ?? 0) > Date.now()) return null;
  let going = underWay.get(name);
  if (!going) {
    // Decided before anything waits, so a refusal here is never another Workspace's answer.
    if (!wasListed(marketplace, packId, version) || queueFull() || !mayFetch(workspaceId)) return null;
    going = inTurn(() => fetched(name, packId, version)).finally(() => underWay.delete(name));
    underWay.set(name, going);
  }
  return going;
}

/** The card drawings of Marketplace Packs (Owners and Admins): one answer for each Pack asked about, in that order, for
 * at most `perCall` of them; null where the card stays plain, as for a version no search here listed lately. Each Pack
 * is `{ packId, version }`, untrusted. Keeps only what a Preview's checks keep too (revoked keys); nothing else is
 * written. */
export async function marketplaceDrawings(actor: Actor, packs: unknown): Promise<(PackCardDrawing | null)[]> {
  assertManages(actor);
  const asked: unknown[] = Array.isArray(packs) ? packs.slice(0, MARKETPLACE_DRAWINGS.perCall) : [];
  const settings = await settingsInEffect();
  const { on, url } = marketplaceConfig(settings);
  if (!on || !url) return asked.map(() => null);
  // Another Marketplace or another trusted key starts afresh.
  const from = `${url.href} ${settings.ZIFFR_MARKETPLACE_PUBLIC_KEY ?? ""}`;
  const found = await Promise.all(asked.map((p) => one(from, url.href, actor.workspaceId, p)));
  // Asked on every answer: a Withdrawal or a revoked key counts for what is kept already. Unknown is a plain card.
  const gone = await noLongerHeld(found.flatMap((f) => (f ? [{ packId: f.packId, key: f.key }] : []))).catch(() => null);
  return found.map((f) => (f && gone && !gone.has(f.packId) ? f.drawing : null));
}
