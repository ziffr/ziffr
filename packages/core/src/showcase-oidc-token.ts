// A GitHub Actions ID token and the Trust it must match (GLOSSARY: Showcase Trust; spec 0102 decision 26, ticket 8b). Pure: no
// database and no network; the key of the token comes in as a function. The token is outside input of the worst kind (anyone can
// post one), so the order is: size and shape, the header (RS256 only, a key id, nothing that points elsewhere), the signature, and only
// then the claims, each checked for its type. The reason a token fails is a short word naming the CLAIM, kept for the Partner's log;
// the caller shows an outsider nothing of it. A token or any part of it is never put in a message.
import { verify, type KeyObject } from "node:crypto";
import type { ShowcaseTrust } from "./showcase-trusts";

/** Who signs the tokens (a Trust's `issuer`). */
export const GITHUB_OIDC_ISSUER = "https://token.actions.githubusercontent.com";
/** The most characters of a token read. */
export const MAX_TOKEN_CHARS = 8192;
/** Seconds of clock difference allowed either way. */
export const SKEW_SECONDS = 60;
/** The longest a token may still have to live when it arrives: GitHub's last minutes, not hours. */
const MAX_REMAINING_SECONDS = 3600;

/** A token that is not accepted; `reason` names the claim or step, never a value. */
export class TokenRejected extends Error {
  constructor(readonly reason: string) {
    super("The token is not accepted.");
    this.name = "TokenRejected";
  }
}
const no = (reason: string) => new TokenRejected(reason);

/** What a verified token says, with the ids as numbers. */
export type GithubClaims = {
  jti: string; exp: number; repository: string; repositoryId: number; ownerId: number; ref: string; refType: string; event: string;
  workflowRef: string; environment: string | null; sha: string | null; actor: string | null; runId: string | null; runAttempt: string;
};

const PART = /^[A-Za-z0-9_-]+$/;
const KID = /^[\x21-\x7e]{1,128}$/;
const ID = /^[1-9][0-9]{0,15}$/;
const WORKFLOW_REF = /^([A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100})\/(\.github\/workflows\/[A-Za-z0-9._-]{1,100}\.ya?ml)@(refs\/heads\/[A-Za-z0-9._/-]{1,200})$/;

function decodeObject(part: string): Record<string, unknown> {
  let v: unknown;
  try { v = JSON.parse(Buffer.from(part, "base64url").toString("utf8")); } catch { throw no("shape"); }
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw no("shape");
  return v as Record<string, unknown>;
}
const text = (c: Record<string, unknown>, name: string, max = 300): string => {
  const v = c[name];
  if (typeof v !== "string" || v.length === 0 || v.length > max) throw no(name);
  return v;
};
const optional = (c: Record<string, unknown>, name: string, max = 300): string | null => (c[name] === undefined ? null : text(c, name, max));
const second = (c: Record<string, unknown>, name: string): number => {
  const v = c[name];
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw no(name);
  return v;
};
const id = (c: Record<string, unknown>, name: string): number => {
  const v = text(c, name, 16);
  if (!ID.test(v)) throw no(name);
  return Number(v);
};

/** Checks a token and gives its claims, or throws TokenRejected. `audience` is this server's address exactly; `keyFor` gives the key
 * GitHub published under a key id (null when unknown); `now` is the clock in milliseconds. */
export async function verifyGithubToken(token: unknown, opts: { audience: string; keyFor: (kid: string) => Promise<KeyObject | null>; now: number }): Promise<GithubClaims> {
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_CHARS) throw no("size");
  const parts = token.split(".");
  if (parts.length !== 3 || !parts.every((p) => PART.test(p)) || parts[2].length > 1024) throw no("shape");
  const header = decodeObject(parts[0]);
  // The algorithm is pinned: whatever the token says, only RS256 counts ("none" and HS256 with a public key as the secret die here).
  if (header.alg !== "RS256" || header.crit !== undefined) throw no("alg");
  if (typeof header.kid !== "string" || !KID.test(header.kid)) throw no("kid");
  const key = await opts.keyFor(header.kid);
  if (!key || key.asymmetricKeyType !== "rsa") throw no("kid");
  let signed = false;
  try { signed = verify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], "base64url")); } catch { signed = false; }
  if (!signed) throw no("signature");
  const c = decodeObject(parts[1]);
  // Only GitHub's issuer exists today. When a second issuer is added, the Trust's `issuer` (showcase_trusts.issuer) must be compared with
  // this token's `iss` (and its key set chosen by it) before anything else is believed; a Trust of one issuer must never accept the other's token.
  if (c.iss !== GITHUB_OIDC_ISSUER) throw no("iss");
  if (c.aud !== opts.audience) throw no("aud");
  const nowS = Math.floor(opts.now / 1000);
  const [exp, nbf, iat] = [second(c, "exp"), second(c, "nbf"), second(c, "iat")];
  if (nowS - SKEW_SECONDS >= exp) throw no("exp");
  if (nowS + SKEW_SECONDS < nbf || nowS + SKEW_SECONDS < iat) throw no("nbf");
  if (exp < iat || exp > nowS + MAX_REMAINING_SECONDS + SKEW_SECONDS) throw no("exp");
  const runId = optional(c, "run_id", 20);
  const sha = optional(c, "sha", 40);
  const actor = optional(c, "actor", 60);
  return {
    jti: text(c, "jti", 200), exp, repository: text(c, "repository", 140), repositoryId: id(c, "repository_id"), ownerId: id(c, "repository_owner_id"),
    ref: text(c, "ref", 220), refType: text(c, "ref_type", 20), event: text(c, "event_name", 40), workflowRef: text(c, "job_workflow_ref", 400),
    environment: optional(c, "environment", 60), sha: sha && /^[0-9a-f]{40}$/.test(sha) ? sha : null, actor: actor && /^[A-Za-z0-9-]{1,39}(\[bot\])?$/.test(actor) ? actor : null,
    runId: runId && /^[0-9]{1,20}$/.test(runId) ? runId : null, runAttempt: /^[0-9]{1,6}$/.test(String(c.run_attempt ?? "")) ? String(c.run_attempt) : "1",
  };
}

/** The claim a token fails against the Trust on, or null when it matches. Decisions, each on purpose:
 * - the repository is matched by GitHub's NUMERIC ids, never by name: a renamed repository still matches, a new one with the old
 *   name does not;
 * - the repository part of `job_workflow_ref` (the file that actually runs, which the workflow cannot choose) must be the token's own
 *   repository, so a reusable workflow of another repository is refused;
 * - that file and its branch must equal the Trust's workflow exactly, AND the branch must be one of the Trust's trusted branches, so a
 *   workflow edited on another branch cannot use the Trust;
 * - the branch the run is on is one of the Trust's, and the event is a push or a manual run (never a pull request or a fork's). */
export function mismatchWithTrust(c: GithubClaims, trust: Pick<ShowcaseTrust, "repositoryId" | "ownerId" | "refs" | "workflow" | "environment">): string | null {
  if (c.repositoryId !== trust.repositoryId) return "repository_id";
  if (c.ownerId !== trust.ownerId) return "repository_owner_id";
  const w = WORKFLOW_REF.exec(c.workflowRef);
  if (!w) return "job_workflow_ref";
  if (w[1].toLowerCase() !== c.repository.toLowerCase()) return "job_workflow_ref";
  if (`${w[2]}@${w[3]}` !== trust.workflow || !trust.refs.includes(w[3])) return "job_workflow_ref";
  if (c.refType !== "branch" || !trust.refs.includes(c.ref)) return "ref";
  if (c.event !== "push" && c.event !== "workflow_dispatch") return "event_name";
  if (trust.environment !== null && c.environment !== trust.environment) return "environment";
  return null;
}
