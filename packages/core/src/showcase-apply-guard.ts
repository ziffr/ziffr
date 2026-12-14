// What an apply of a Showcase File may say about itself (GLOSSARY: Showcase Version, Linked Showcase; spec 0102 decisions 21 and 23):
// the Version it expects to be live (`expectLive`) and where its file came from (a repository, a commit). Pure rules, no database.
// SECURITY: both come from a client and are outside input. Shapes and sizes are checked here and every refusal is one plain
// sentence that names no id of another Partner. A source sent with a key is only ever `stated`: it can lie, so it is shown as
// "as stated" and never as `verified` (that needs the CI system's signed token, ticket 8b).
import { cleanSource, type ShowcaseVersionSource } from "./showcase-versions";

/** What an apply asks for besides "build the stored file". */
export type ApplyAsk = { expectLive?: number | null; source?: ShowcaseVersionSource; provenance?: "stated" };
/** Either the ask in a clean form, or the one sentence that says what is wrong with it. */
export type ApplyAskResult = { ok: true; ask: ApplyAsk } | { ok: false; message: string };

const REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}(?:\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}){1,3}$/;
const COMMIT = /^[0-9a-f]{7,64}$/i;
const NO_CONTROL = /^[^\u0000-\u001f\u007f]{1,200}$/;

/** Reads `{ expectLive, source }` from a request body (already parsed). Unknown fields are refused, not ignored, so a misspelt
 * `expectLive` cannot silently switch the precondition off. */
export function readApplyAsk(raw: unknown): ApplyAskResult {
  if (raw === undefined || raw === null) return { ok: true, ask: {} };
  if (typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "The request is an object, such as {\"expectLive\": 14}." };
  const body = raw as Record<string, unknown>;
  const stray = Object.keys(body).find((k) => k !== "expectLive" && k !== "source");
  if (stray !== undefined) return { ok: false, message: "The request may hold only expectLive and source." };
  const ask: ApplyAsk = {};
  if ("expectLive" in body) {
    const v = body.expectLive;
    if (v !== null && !(typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 1_000_000_000)) return { ok: false, message: "expectLive is the number of the Version you saw live, or null when none was." };
    ask.expectLive = v as number | null;
  }
  if ("source" in body) {
    const s = body.source as Record<string, unknown> | null;
    if (typeof s !== "object" || s === null || Array.isArray(s) || s.kind !== "git") return { ok: false, message: "source is {\"kind\":\"git\", \"repository\", \"commit\", \"ref\"} (and optionally run and actor)." };
    const text = (k: string, pattern: RegExp, optional = false): string | null | undefined => {
      const v = s[k];
      if (v === undefined && optional) return undefined;
      return typeof v === "string" && pattern.test(v) ? v : null;
    };
    const repository = text("repository", REPOSITORY);
    const commit = text("commit", COMMIT);
    const ref = text("ref", NO_CONTROL, true) ?? (s.ref === undefined ? "unknown" : null);
    const run = text("run", NO_CONTROL, true);
    const actor = text("actor", /^[^\u0000-\u001f\u007f]{1,80}$/, true);
    if (!repository || !commit || ref === null || run === null || actor === null) return { ok: false, message: "source needs a repository such as owner/name and a commit of hexadecimal digits (a ref is optional); run and actor are short plain text." };
    ask.source = cleanSource({ kind: "git", repository, commit, ref, ...(run ? { run } : {}), ...(actor ? { actor } : {}) });
    ask.provenance = "stated";
  }
  return { ok: true, ask };
}

/** The sentence refusing a source that is not the linked repository, or null when it may go on. A Showcase with no link accepts
 * any source; a linked one accepts only its repository (spelling in capitals does not matter). */
export function linkedRefusal(linkedTo: string | null | undefined, source: ShowcaseVersionSource | undefined): string | null {
  if (!linkedTo) return null;
  if (source?.kind === "git" && source.repository.toLowerCase() === linkedTo.toLowerCase()) return null;
  return `This Showcase is linked to ${linkedTo}. Merge your change there, or ask your Showcase Admin to unlink it.`;
}

/** The sentence refusing an apply whose expected live Version is not the live one, or null when they agree. */
export function expectLiveRefusal(expected: number | null | undefined, live: number | null): string | null {
  if (expected === undefined || expected === live) return null;
  const was = expected === null ? "no Version to be live yet" : `Version ${expected} to be live`;
  const is = live === null ? "no Version is live" : `Version ${live} is live`;
  return `You expected ${was}, but ${is}. Nothing was applied. Look at the Showcase as it is now, then run the apply again.`;
}

/** The sentence for an apply of a Showcase that is held (spec 0102 decision 22): which Version stands, and which one waits, if any. */
export function heldRefusal(live: number | null, waiting: number | null): string {
  const at = live === null ? "as it is" : `at Version ${live}`;
  return `The Showcase is held ${at}; unhold to apply${waiting === null ? " a new file" : ` Version ${waiting}`}. Nothing was applied.`;
}
