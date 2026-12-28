// The pictures of Marketplace Starter Kits (spec 0143, step 3; GLOSSARY: Marketplace, Starter Kit). A listing names
// screenshots and a logo; the Installation's server fetches them and serves them from its own address, so a browser never
// calls the Marketplace.
// Security: a picture is not part of the signed file, so it is untrusted. Only Owners and Admins (who see the page) are
// answered; only a path a search here listed lately is fetched (marketplace-listed.ts), and only from the Marketplace in
// effect; only PNG, JPEG and WebP by their first bytes (never SVG, whatever the Marketplace calls it); and everything is
// bounded: bytes each, fetches at once, in an hour for one Workspace and for all, and what stays in memory. Nothing of a
// Workspace is sent: the request names the path alone.
import { MARKETPLACE_CONTRACT, MARKETPLACE_PICTURE_PATTERN } from "@ziffr/pack/marketplace";
import type { Actor } from "./actor";
import { marketplaceConfig, marketplaceTransport } from "./marketplace";
import { wasListedPicture } from "./marketplace-listed";
import { assertManages } from "./packs";
import { settingsInEffect } from "./settings-in-effect";

/** The limits of fetching and keeping pictures. */
export const MARKETPLACE_PICTURES = {
  bytesEach: 2 * 1024 * 1024,
  atOnce: 6,
  waiting: 200,
  fetchesAnHour: 600,
  fetchesAWorkspace: 300,
  bytes: 48 * 1024 * 1024,
  keptMs: 6 * 60 * 60 * 1000,
  failedMs: 60 * 1000,
} as const;

/** A picture to serve, with the type its bytes showed. */
export type MarketplacePicture = { bytes: Buffer; contentType: "image/png" | "image/jpeg" | "image/webp" };

// The contract's own rule for a picture's path.
const PATH = new RegExp(MARKETPLACE_PICTURE_PATTERN);

/** The type of a picture by its content alone; null for anything that is not a PNG, JPEG or WebP. */
export function pictureType(b: Buffer): MarketplacePicture["contentType"] | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

type Kept = MarketplacePicture & { until: number };

const kept = new Map<string, Kept>();
const failed = new Map<string, number>();
const underWay = new Map<string, Promise<Kept | null>>();
const waiting: (() => void)[] = [];
let running = 0;
let bytes = 0;
const freshHour = (from: number) => ({ from, fetches: 0, by: new Map<string, number>() });
let hour = freshHour(0);

/** Forgets every kept picture, failure and count; for tests. */
export function forgetMarketplacePictures(): void {
  kept.clear();
  failed.clear();
  underWay.clear();
  bytes = 0;
  hour = freshHour(0);
}

function drop(name: string): void {
  const had = kept.get(name);
  if (!had) return;
  bytes -= had.bytes.length;
  kept.delete(name);
}

// The one used longest ago goes first: a Map keeps the order of setting, and a read sets again.
function keep(name: string, entry: Kept): void {
  drop(name);
  kept.set(name, entry);
  bytes += entry.bytes.length;
  for (const oldest of kept.keys()) {
    if (bytes <= MARKETPLACE_PICTURES.bytes) break;
    drop(oldest);
  }
}

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running < MARKETPLACE_PICTURES.atOnce) running++;
  else await new Promise<void>((go) => waiting.push(go));
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

function mayFetch(workspaceId: string): boolean {
  const now = Date.now();
  if (now - hour.from >= 60 * 60 * 1000) hour = freshHour(now);
  const own = hour.by.get(workspaceId) ?? 0;
  if (hour.fetches >= MARKETPLACE_PICTURES.fetchesAnHour || own >= MARKETPLACE_PICTURES.fetchesAWorkspace) return false;
  hour.fetches++;
  hour.by.set(workspaceId, own + 1);
  return true;
}

async function fetched(name: string, url: URL, env: Record<string, string | undefined>): Promise<Kept | null> {
  try {
    const answer = await marketplaceTransport.request(url, { method: "GET", binary: true, maxBytes: MARKETPLACE_PICTURES.bytesEach, env });
    const body = answer.status === 200 && !answer.tooBig ? answer.bytes : undefined;
    const contentType = body ? pictureType(body) : null;
    if (body && contentType) {
      const entry: Kept = { bytes: body, contentType, until: Date.now() + MARKETPLACE_PICTURES.keptMs };
      keep(name, entry);
      return entry;
    }
  } catch { /* a missing picture is a card without one */ }
  failed.delete(name);
  failed.set(name, Date.now() + MARKETPLACE_PICTURES.failedMs);
  if (failed.size > 500) failed.delete(failed.keys().next().value!);
  return null;
}

/** A picture of a listed Starter Kit (Owners and Admins), by the path its listing names; null for any other path, a
 * picture that is not a PNG, JPEG or WebP or is too large, or while the connection is off. */
export async function marketplacePicture(actor: Actor, path: unknown): Promise<MarketplacePicture | null> {
  assertManages(actor);
  if (typeof path !== "string" || path.length > MARKETPLACE_CONTRACT.picturePath || !PATH.test(path)) return null;
  const settings = await settingsInEffect();
  const { on, url } = marketplaceConfig(settings);
  if (!on || !url || !wasListedPicture(url.href, path)) return null;
  const name = `${url.href} ${path}`;
  const had = kept.get(name);
  if (had && had.until > Date.now()) {
    keep(name, had);
    return had;
  }
  drop(name);
  if ((failed.get(name) ?? 0) > Date.now()) return null;
  let going = underWay.get(name);
  if (!going) {
    if ((running >= MARKETPLACE_PICTURES.atOnce && waiting.length >= MARKETPLACE_PICTURES.waiting) || !mayFetch(actor.workspaceId)) return null;
    going = inTurn(() => fetched(name, new URL(path, url), settings)).finally(() => underWay.delete(name));
    underWay.set(name, going);
  }
  return going;
}
