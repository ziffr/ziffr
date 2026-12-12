// The read side of the Showcase service's admin API (GLOSSARY: Showcase Key, Showcase Partner, Showcase File; spec 0101 ticket 5): what a Showcase Key may read, always as the actor `showcaseKeyActor` made, so the Partner check of
// showcase-service.ts stands in front of every call. Reads: the closed lists, a check and a plain summary of a file sent in the
// request (stored nowhere), the service's status and the Partner's own Showcases with the quota used. Nothing here changes a
// Showcase. What comes back is only what the caller may see: their Partner's Showcases, words the kit prints for anyone.
// SECURITY: a bundle is outside input. `readBundle` (packages/showcase) bounds it before anything else looks at it, and the answer
// to a bad one is the kit's own sentences, never a stack, a path of this server or a database message.
import { BUNDLE_LIMITS, bundleShapeOf, SKILL_TEXT, SKILL_VERSION, checkShowcaseText, explain, metaLine, readBundle, SHOWCASE_FORMAT, vocabulary, type BundleError, type BundleShape, type ExpandedShowcase, type Mistake } from "@ziffr/showcase";
import { db } from "./db";
import { RUNNER_VERSION } from "./showcase-runner";
import type { ShowcaseKeyAuth } from "./showcase-keys";
import { getShowcase, listShowcases, showcaseGate, type ShowcaseRecord, type ShowcaseServiceActor } from "./showcase-service";

/** Calls one Showcase Key may make a minute (Installation Setting ZIFFR_SHOWCASE_READS_PER_MINUTE; spec 0101 decision 11). */
export const SHOWCASE_READS_PER_MINUTE = 120;
/** The most bytes of a body the routes read (a bundle as sent, spec 0101 decision 15). */
export const SHOWCASE_BODY_BYTES = BUNDLE_LIMITS.bodyBytes;
/** The most seconds a refused call is told to wait. */
const MAX_WAIT = 60;

/** How many Showcases a Partner has and may have. */
export type ShowcaseQuota = { used: number; max: number };
/** What `check` and `explain` answer. `ok` is true only when there is no mistake of the bundle and none of the file. */
export type BundleCheck = { ok: boolean; errors: BundleError[]; mistakes: Mistake[]; ignored: string[]; summary?: string[] };

/** The current text of the showcase-file skill and its version. The same for every caller, so nothing here depends on the actor; it is asked for one so the key was checked first. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the actor is only the proof that the key was checked
export function showcaseSkillAnswer(_actor: ShowcaseServiceActor): { version: string; text: string } {
  return { version: SKILL_VERSION, text: SKILL_TEXT };
}

async function readsPerMinute(): Promise<number> {
  const { data } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_READS_PER_MINUTE").maybeSingle();
  const n = Number(String(data?.value ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : SHOWCASE_READS_PER_MINUTE;
}

/** Lets one call of the key through, or says how many seconds to wait. Counted in the database per key, before the route reads a
 * body. A failure to ask is a refusal, never a pass. */
export async function admitShowcaseKeyCall(auth: Pick<ShowcaseKeyAuth, "keyId">): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  try {
    const { data, error } = await db().rpc("showcase_key_admit", { p_key_id: auth.keyId, p_limit: await readsPerMinute() });
    if (error || typeof data !== "number") return { ok: false, retryAfter: MAX_WAIT };
    return data === 0 ? { ok: true } : { ok: false, retryAfter: Math.min(Math.max(1, Math.floor(data)), MAX_WAIT) };
  } catch {
    return { ok: false, retryAfter: MAX_WAIT };
  }
}

/** The closed lists a Showcase File may use, as `showcase vocabulary` prints them. */
export async function showcaseVocabulary(actor: ShowcaseServiceActor): Promise<Record<string, readonly string[]>> {
  await showcaseGate(actor, "builder", "showcase:read");
  return vocabulary();
}

async function quotaOf(partnerId: string, max: number): Promise<ShowcaseQuota> {
  const { count } = await db().from("showcases").select("id", { count: "exact", head: true }).eq("partner_id", partnerId);
  return { used: count ?? 0, max };
}

/** Which file formats and Runner version this server builds, and the Partner's quota. */
export async function showcaseServiceStatus(actor: ShowcaseServiceActor): Promise<{ formats: string[]; runnerVersion: number; partner: { name: string; slug: string }; quota: ShowcaseQuota }> {
  const { partner } = await showcaseGate(actor, "builder", "showcase:read");
  return { formats: [SHOWCASE_FORMAT], runnerVersion: RUNNER_VERSION, partner: { name: partner.name, slug: partner.slug }, quota: await quotaOf(partner.id, partner.max_showcases) };
}

/** The Partner's Showcases (a one-Showcase key sees that one) with the Partner's quota. */
export async function listShowcasesWithQuota(actor: ShowcaseServiceActor): Promise<{ showcases: ShowcaseRecord[]; quota: ShowcaseQuota }> {
  const { partner } = await showcaseGate(actor, "builder", "showcase:read");
  return { showcases: await listShowcases(actor), quota: await quotaOf(partner.id, partner.max_showcases) };
}

/** One Showcase of the Partner with the quota; another Partner's or none is ShowcaseNotFound, the same answer. */
export async function getShowcaseWithQuota(actor: ShowcaseServiceActor, name: string): Promise<{ showcase: ShowcaseRecord; quota: ShowcaseQuota }> {
  const { partner } = await showcaseGate(actor, "builder", "showcase:read");
  return { showcase: await getShowcase(actor, name), quota: await quotaOf(partner.id, partner.max_showcases) };
}

/** Reads and checks a bundle body without any gate: the one check `check`, `explain` and the upload all run, so a file that passes
 * one passes the others. `expanded` is the file with loops applied, when it passes. Never throws for a bad bundle. */
export function checkBundleBytes(bytes: Uint8Array, contentType: string | undefined, withSummary = false): BundleCheck & { expanded?: ExpandedShowcase; files?: ReadonlyMap<string, Uint8Array>; shape?: BundleShape } {
  const read = readBundle(bytes, contentType);
  if (!read.ok) return { ok: false, errors: read.errors, mistakes: [], ignored: [] };
  const raw = read.files.get("showcase.json");
  if (!raw) return { ok: false, errors: [{ code: "no_file", path: "showcase.json", message: "The bundle has no showcase.json.", fix: "Put the Showcase File at the top of the folder, named showcase.json." }], mistakes: [], ignored: read.ignored };
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(raw); } catch {
    return { ok: false, errors: [{ code: "not_text", path: "showcase.json", message: "showcase.json is not text in UTF-8.", fix: "Save the file as UTF-8 text." }], mistakes: [], ignored: read.ignored };
  }
  const result = checkShowcaseText(text, { readFile: (p) => read.files.get(p) });
  const out: BundleCheck & { expanded?: ExpandedShowcase; files?: ReadonlyMap<string, Uint8Array>; shape?: BundleShape } = { ok: result.ok, errors: [], mistakes: result.mistakes, ignored: read.ignored, files: read.files, shape: bundleShapeOf(bytes, contentType) };
  if (result.ok && result.expanded) out.expanded = result.expanded;
  if (withSummary && result.ok && result.expanded) out.summary = [...(metaLine(result.expanded) ? [metaLine(result.expanded) as string] : []), ...explain(result.expanded)];
  return out;
}

/** Reads and checks a bundle body without storing it (`summary` adds the plain-language reading when asked and the file passes). */
async function checked(actor: ShowcaseServiceActor, bytes: Uint8Array, contentType: string | undefined, withSummary: boolean): Promise<BundleCheck> {
  await showcaseGate(actor, "builder", "showcase:read");
  const answer: BundleCheck & { expanded?: unknown; files?: unknown; shape?: unknown } = checkBundleBytes(bytes, contentType, withSummary);
  delete answer.expanded;
  delete answer.files;
  delete answer.shape;
  return answer;
}

/** Checks a bundle sent in the request, stores nothing. */
export const checkShowcaseBundle = (actor: ShowcaseServiceActor, bytes: Uint8Array, contentType?: string) => checked(actor, bytes, contentType, false);
/** Checks a bundle and, when it passes, reads it back in plain sentences with the to-do list of connections only a person can make. */
export const explainShowcaseBundle = (actor: ShowcaseServiceActor, bytes: Uint8Array, contentType?: string) => checked(actor, bytes, contentType, true);
