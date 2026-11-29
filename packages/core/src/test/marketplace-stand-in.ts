// A stand-in for a Marketplace's side of publishing, for tests (spec 0073, GLOSSARY: Marketplace, Hand-over, Status
// Key): it takes a Hand-over, gives the window's message and answers the status question, as the contract says
// (docs/reference/marketplace.md). Only a browser with the cookie of a Hand-over's answer continues it. It keeps
// everything in memory, knows one publisher and asks for no code: a test confirms and moves a Hand-over itself. It says nothing about how a real service works.
import { checkPack } from "@ziffr/pack";
import { checkMarketplaceAnswer, packSha256, STATUS_PATH, statusFindings, type HandOverStatus } from "@ziffr/pack/marketplace";
import { HAND_OVER_LIMITS, newToken, packNaming, packWithHandle, readHandOver, statusKeyMessage, UNCHOSEN_HANDLE } from "@ziffr/pack/marketplace-publish";

/** A state a test moves a confirmed Hand-over to, with what the state says. */
export type StandInMove =
  | { state: "waiting-for-signer" | "waiting-for-release" | "published" | "expired" }
  | { state: "held"; reasons: string[] }
  | { state: "withdrawn"; reason: string }
  | { state: "refused"; findings: { path: string; line?: number; message: string }[] };

type Kept = { file: string; origin: string; data: string; cookie: string; move: StandInMove | null; at: number };

/** A stand-in Marketplace for one publisher with this handle; `now` is the clock, in milliseconds. */
export function marketplaceStandIn({ handle = "someone", now = Date.now }: { handle?: string; now?: () => number } = {}) {
  const kept = new Map<string, Kept>();
  /** The Status Key of each Hand-over, under the address its window's later steps name it by. */
  const pages = new Map<string, string>();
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
    /** `POST publish`: the form's body and its `Origin` header. A sound Pack gives the message the window sends, the
     * only origin it goes to, the address of the window's later steps and the `Set-Cookie` header of the answer;
     * anything else gives what the window shows, and no Status Key. */
    handOver(body: string, originHeader: string | null) {
      const read = readHandOver(body, originHeader);
      if (!read.ok) return { ok: false as const, findings: statusFindings(read.problems) };
      const { file, origin, nonce } = read.value;
      const checked = checkPack(file);
      if (!checked.ok) return { ok: false as const, findings: statusFindings(checked.problems) };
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
    /** `POST v1/publish/status`: 400 for a request outside the contract, 404 for a key it does not know. */
    answer(path: string, body: string): { status: number; body: string } {
      if (path !== STATUS_PATH) return { status: 404, body: "" };
      const asked = checkMarketplaceAnswer<{ statusKey: string }>("statusRequest", body);
      if (!asked.ok) return { status: 400, body: "" };
      const one = kept.get(asked.value.statusKey);
      return one ? { status: 200, body: JSON.stringify(status(one)) } : { status: 404, body: "" };
    },
  };
}
