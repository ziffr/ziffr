// A stand-in for a Marketplace, for tests (specs 0072 and 0073, GLOSSARY: Marketplace, Hand-over, Status Key, Pack
// Tag, Featured Pack). It serves the search and the update check from the Packs a test publishes to it, each in the
// newest version the asker can read. Of publishing it takes a Hand-over, gives the window's message and answers the status question, as the contract says
// (docs/reference/marketplace.md). Only a browser with the cookie of a Hand-over's answer continues it. It keeps
// everything in memory, knows one publisher and asks for no code: a test confirms and moves a Hand-over itself. It says nothing about how a real service works.
import { checkPack } from "@ziffr/pack";
import { checkCarriedFlows } from "@ziffr/pack/carried-flows";
import { checkMarketplaceAnswer, MARKETPLACE_CONTRACT, MARKETPLACE_FILTERS, packSha256, STATUS_PATH, statusFindings, UNSTATED_ZIFFR, type HandOverStatus, type MarketplaceListing, type MarketplaceSearch } from "@ziffr/pack/marketplace";
import { packTagKey } from "@ziffr/pack/pack-tag";
import { HAND_OVER_LIMITS, newToken, packNaming, packWithHandle, readHandOver, statusKeyMessage, UNCHOSEN_HANDLE } from "@ziffr/pack/marketplace-publish";
import { versionBelow } from "../pack";

/** A state a test moves a confirmed Hand-over to, with what the state says. */
export type StandInMove =
  | { state: "waiting-for-signer" | "waiting-for-release" | "published" | "expired" }
  | { state: "held"; reasons: string[] }
  | { state: "withdrawn"; reason: string }
  | { state: "refused"; findings: { path: string; line?: number; message: string }[] };

type Kept = { file: string; origin: string; data: string; cookie: string; move: StandInMove | null; at: number };

/** What the Marketplace says of a published version beyond what its file says. */
export type StandInListed = Pick<MarketplaceListing, "firstSteps" | "topics" | "newCreator">;

type Published = { listing: MarketplaceListing; minimum: string; order: number; withdrawn: boolean };

// The Packs of one search, filtered and ordered as the contract says, before the list is cut. A Pack naming nothing for
// a chosen filter stays, after those that name it, those naming more of the chosen filters first.
function found(all: MarketplaceListing[], search: MarketplaceSearch): MarketplaceListing[] {
  const words = (search.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const chosen = Object.entries(MARKETPLACE_FILTERS).flatMap(([name, part]) => {
    const value = search[name as keyof typeof MARKETPLACE_FILTERS];
    return value ? [{ part, value }] : [];
  });
  return all
    .filter((l) => {
      const text = [l.name, l.summary, l.author, ...(l.tags ?? [])].join("\n").toLowerCase();
      return words.every((w) => text.includes(w))
        && (!search.tag || (l.tags ?? []).some((t) => packTagKey(t) === packTagKey(search.tag!)))
        && (!search.madeFor || (l.madeFor ?? []).includes(search.madeFor))
        && (!search.firstSteps || l.firstSteps === true);
    })
    .flatMap((l) => {
      let named = 0;
      for (const { part, value } of chosen) {
        const values: string[] | undefined = l.audience?.[part];
        if (!values?.length) continue;
        if (!values.includes(value)) return [];
        named++;
      }
      return [{ l, named }];
    })
    // A stable sort: within one place the newest stay first.
    .sort((a, b) => Number(a.named < chosen.length) - Number(b.named < chosen.length) || b.named - a.named)
    .map((x) => x.l);
}

/** A stand-in Marketplace for one publisher with this handle; `now` is the clock, in milliseconds. */
export function marketplaceStandIn({ handle = "someone", now = Date.now }: { handle?: string; now?: () => number } = {}) {
  const kept = new Map<string, Kept>();
  /** The Status Key of each Hand-over, under the address its window's later steps name it by. */
  const pages = new Map<string, string>();
  /** The published versions of each Pack, and the Featured Packs. */
  const packs = new Map<string, Published[]>();
  const featured = new Map<string, { rank: number; line: string }>();
  const descriptions = new Map<string, string>();
  let published = 0;
  // Each Pack in the newest version an asker of this Ziffr version can read, the newest first.
  function readable(ziffr: string): MarketplaceListing[] {
    return [...packs.values()]
      .flatMap((versions) => {
        const newest = [...versions].reverse().find((v) => !v.withdrawn && !versionBelow(ziffr, v.minimum));
        return newest ? [newest] : [];
      })
      .sort((a, b) => b.order - a.order)
      .map(({ listing }) => ({
        ...listing,
        ...(descriptions.has(listing.id) ? { description: descriptions.get(listing.id)! } : {}),
        ...(featured.has(listing.id) ? { featured: featured.get(listing.id)! } : {}),
      }));
  }
  function search(query: URLSearchParams): { status: number; body: string } {
    const asked: Record<string, string> = Object.fromEntries(query);
    const read = checkMarketplaceAnswer<MarketplaceSearch>("searchRequest", JSON.stringify(asked));
    if (!read.ok || Object.keys(asked).length !== [...query].length) return { status: 400, body: "" };
    const all = found(readable(read.value.ziffr ?? UNSTATED_ZIFFR), read.value);
    let listed = all.slice(0, MARKETPLACE_CONTRACT.results);
    // The list without a search holds every Featured Pack, also one older than the newest that fit.
    if (!Object.entries(read.value).some(([name, value]) => name !== "ziffr" && value)) {
      const older = all.slice(MARKETPLACE_CONTRACT.results).filter((l) => l.featured);
      if (older.length) {
        const others = listed.filter((l) => !l.featured);
        const dropped = new Set(others.slice(others.length - older.length));
        listed = [...listed.filter((l) => !dropped.has(l)), ...older];
      }
    }
    return { status: 200, body: JSON.stringify({ packs: listed }) };
  }
  function updates(body: string): { status: number; body: string } {
    const read = checkMarketplaceAnswer<{ ziffr: string; installed: { id: string; version: string }[] }>("updatesRequest", body);
    if (!read.ok) return { status: 400, body: "" };
    const now = new Map(readable(read.value.ziffr).map((l) => [l.id, l.version]));
    const newer = read.value.installed.flatMap(({ id, version }) => (now.has(id) && versionBelow(version, now.get(id)!) ? [{ id, version: now.get(id)! }] : []));
    return { status: 200, body: JSON.stringify({ updates: newer }) };
  }
  const known = (statusKey: string) => {
    const one = kept.get(statusKey);
    if (!one) throw new Error("The stand-in knows no such Hand-over.");
    return one;
  };
  const expired = (one: Kept) => one.move?.state === "expired" || (!one.move && now() - one.at >= HAND_OVER_LIMITS.unconfirmedSeconds * 1000);
  // The Hand-over at `page` for a request with this `Cookie` header: null alike for an unknown address, one that has
  // expired and a browser without its cookie.
  function continued(page: string, cookies: string): Kept | null {
    const one = kept.get(pages.get(page) ?? "");
    return one && !expired(one) && cookies.split("; ").includes(one.cookie) ? one : null;
  }
  function status(one: Kept): HandOverStatus {
    if (expired(one)) return { state: "expired" };
    const about = { ...packNaming(one.file)!, sha256: packSha256(one.file) };
    const move = one.move;
    if (!move) return { state: "waiting-for-person", ...about };
    return { ...(move as Exclude<StandInMove, { state: "expired" }>), ...about };
  }
  return {
    /** Puts a version into the list, as if signed and released; later calls are later versions. */
    publish(file: string, said: StandInListed = {}): void {
      const checked = checkPack(file);
      if (!checked.ok) throw new Error(`${checked.problems[0].path}: ${checked.problems[0].message}`);
      const { id, name, summary, author, license, version, audience, tags, madeFor, ziffr } = checked.pack;
      const listing: MarketplaceListing = { id, name, summary, author: author.name, license, version, ...(audience ? { audience } : {}), ...(tags ? { tags } : {}), ...(madeFor ? { madeFor } : {}), ...said };
      packs.set(id, [...(packs.get(id) ?? []), { listing, minimum: ziffr?.replace(/^>=/, "") ?? "0", order: ++published, withdrawn: false }]);
    },
    /** The moderator replaces a Pack's description in the list; the signed file stays as it is. */
    replaceDescription(id: string, description: string): void {
      if (!packs.has(id)) throw new Error("Only a published Pack can be described.");
      descriptions.set(id, description);
    },
    /** The moderator features a Pack at this rank, in the place of whichever had it. */
    feature(id: string, rank: number, line: string): void {
      if (!packs.get(id)?.some((v) => !v.withdrawn)) throw new Error("Only a published Pack can be featured.");
      for (const [other, place] of featured) if (place.rank === rank) featured.delete(other);
      featured.set(id, { rank, line });
    },
    /** Withdraws one version, or every version; a Pack with none left is no longer featured. */
    withdraw(id: string, version?: string): void {
      for (const v of packs.get(id) ?? []) if (!version || v.listing.version === version) v.withdrawn = true;
      if (!packs.get(id)?.some((v) => !v.withdrawn)) featured.delete(id);
    },
    /** `POST publish`: the form's body and its `Origin` header. A sound Pack gives the message the window sends, the
     * only origin it goes to, the address of the window's later steps and the `Set-Cookie` header of the answer;
     * anything else gives what the window shows, and no Status Key. */
    handOver(body: string, originHeader: string | null) {
      const read = readHandOver(body, originHeader);
      if (!read.ok) return { ok: false as const, findings: statusFindings(read.problems) };
      const { file, origin, nonce } = read.value;
      const checked = checkPack(file);
      if (!checked.ok) return { ok: false as const, findings: statusFindings(checked.problems) };
      const carried = checkCarriedFlows(checked.pack, read.value.flows);
      if (!carried.ok) return { ok: false as const, findings: [{ path: "flows", message: carried.problem }] };
      const theirs = checked.pack.id.split("/")[0];
      if (theirs !== UNCHOSEN_HANDLE && theirs !== handle) return { ok: false as const, findings: [{ path: "id", message: "Is under another publisher’s handle." }] };
      const statusKey = newToken();
      const id = newToken();
      const page = `publish/${id}`;
      const cookie = `__Host-hand-over-${id}=${newToken()}`;
      const data = statusKeyMessage(nonce, statusKey);
      kept.set(statusKey, { file, origin, data, cookie, move: null, at: now() });
      pages.set(page, statusKey);
      const setCookie = `${cookie}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${HAND_OVER_LIMITS.unconfirmedSeconds}`;
      return { ok: true as const, statusKey, targetOrigin: origin, data, page, setCookie };
    },
    /** A later step of the window, such as a reload of `page`: what it shows and sends to a browser with this `Cookie`
     * header, or null when that browser did not post the Hand-over. */
    open(page: string, cookies: string): { file: string; origin: string; data: string } | null {
      const one = continued(page, cookies);
      return one && { file: one.file, origin: one.origin, data: one.data };
    },
    /** The person confirms with their code, in the browser with this `Cookie` header: a handle not chosen yet is put in,
     * and the version goes on to the signer, or for Ziffr's own to wait for its release. */
    confirm(page: string, cookies: string): void {
      const one = continued(page, cookies);
      if (!one || one.move) throw new Error("Only the browser that posted a Hand-over that waits can confirm it.");
      if (packNaming(one.file)!.id.startsWith(`${UNCHOSEN_HANDLE}/`)) {
        const named = packWithHandle(one.file, handle);
        if (named === null) throw new Error("The handle cannot be put into this file.");
        one.file = named;
      }
      one.move = { state: handle === "ziffr" ? "waiting-for-release" : "waiting-for-signer" };
    },
    /** Moves a confirmed Hand-over on, or lets any Hand-over expire. */
    move(statusKey: string, to: StandInMove): void {
      const one = known(statusKey);
      if (!one.move && to.state !== "expired") throw new Error("Nothing moves before the person confirmed.");
      one.move = to;
    },
    /** `GET v1/packs?…`, `POST v1/updates` and `POST v1/publish/status`: 400 for a request outside the contract, 404
     * for another path or a Status Key it does not know. */
    answer(path: string, body = ""): { status: number; body: string } {
      if (path === "v1/packs" || path.startsWith("v1/packs?")) return search(new URLSearchParams(path.slice("v1/packs".length)));
      if (path === "v1/updates") return updates(body);
      if (path !== STATUS_PATH) return { status: 404, body: "" };
      const asked = checkMarketplaceAnswer<{ statusKey: string }>("statusRequest", body);
      if (!asked.ok) return { status: 400, body: "" };
      const one = kept.get(asked.value.statusKey);
      return one ? { status: 200, body: JSON.stringify(status(one)) } : { status: 404, body: "" };
    },
  };
}
