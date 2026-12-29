// The sign-in of a connected GitHub repository (spec 0144; GLOSSARY: Feed, Feed Key). A run of the repository proves
// itself with GitHub's signed identity token; GitHub lets that token live minutes, less than a first run takes, so it
// is swapped at once for a pass of half an hour. A pass acts as the connection's own Feed Key and nothing more, so it
// only reaches /api/v1/feed, only writes that Feed's numbers, and stops when the key is revoked. No secret is kept in
// GitHub. The token is untrusted until the signature, issuer, time, audience, repository, workflow file, branch and
// event have all been checked.
import { createHash, randomBytes } from "node:crypto";
import { actorOfKey, KEY_ROW } from "./access-keys";
import type { FeedActor } from "./actor";
import { db } from "./db";
import { githubKey, type JwksDeps } from "./showcase-oidc-keys";
import { MAX_TOKEN_CHARS, TokenRejected, verifyGithubToken, type GithubClaims } from "./showcase-oidc-token";

/** How every pass begins, so it is told apart from a key at sight. */
export const GITHUB_PASS_PREFIX = "zgh_";
/** How long a pass works: long enough for a first run that reads a year of history. */
export const GITHUB_PASS_MINUTES = 30;

const hashOf = (pass: string) => createHash("sha256").update(pass).digest("hex");

// The same path as GITHUB_WORKFLOW_PATH (github-connect.ts), which this module does not load: access-keys imports it.
const WORKFLOW_REF = /^([^@]+)\/\.github\/workflows\/ziffr-github-feed\.yml@(refs\/(?:heads|tags)\/[^@]+)$/;
const EVENTS = ["push", "schedule", "workflow_dispatch", "release"];

/** Whether the run is the Ziffr file of this repository, on a branch we accept: null if not, else the branch to hold the
 * connection to ("" for a release, which runs on its tag). Another workflow file, a pull request, another branch or a
 * workflow of another repository gets nothing, whatever `id-token` rights it has. */
function runBranch(c: GithubClaims, pinned: string | null): string | null {
  const w = WORKFLOW_REF.exec(c.workflowRef);
  if (!w || w[1].toLowerCase() !== c.repository.toLowerCase() || !EVENTS.includes(c.event)) return null;
  if (c.event === "release") return c.refType === "tag" && c.ref.startsWith("refs/tags/") && w[2] === c.ref ? "" : null;
  const branch = /^refs\/heads\/(main|master)$/.exec(w[2])?.[1];
  if (!branch || c.ref !== w[2] || c.refType !== "branch") return null;
  return pinned === null || pinned === branch ? branch : null;
}

/** The audience a token claims, unchecked: only used to find which connection to check it against. */
function claimedAudience(token: string): string | null {
  if (token.length > MAX_TOKEN_CHARS) return null;
  try {
    const aud = (JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { aud?: unknown }).aud;
    return typeof aud === "string" && aud.length <= 200 ? aud : null;
  } catch {
    return null;
  }
}

async function keyRow(id: number) {
  const { data } = await db().from("access_keys").select(KEY_ROW).eq("id", id).maybeSingle();
  return data;
}

/** Swaps a GitHub identity token for a pass. Null for every refusal, so a caller cannot tell why. */
export async function githubPass(token: unknown, deps: JwksDeps = {}): Promise<{ pass: string; expiresIn: number } | null> {
  if (typeof token !== "string") return null;
  const audience = claimedAudience(token);
  if (!audience) return null;
  const { data: c, error } = await db().from("github_connections").select("workspace_id, repository, repository_id, key_id, branch").eq("audience", audience).maybeSingle();
  if (error) throw new Error("The connection could not be read.");
  if (!c?.key_id) return null;
  const now = (deps.now ?? Date.now)();
  let claims;
  try {
    claims = await verifyGithubToken(token, { audience, keyFor: (kid) => githubKey(kid, deps), now });
  } catch (e) {
    if (e instanceof TokenRejected) return null;
    throw e;
  }
  if (claims.repository.toLowerCase() !== (c.repository as string).toLowerCase()) return null;
  if (c.repository_id !== null && Number(c.repository_id) !== claims.repositoryId) return null;
  const branch = runBranch(claims, c.branch as string | null);
  if (branch === null) return null;
  const k = await keyRow(Number(c.key_id));
  if (!k || k.workspace_id !== c.workspace_id || k.revoked_at) return null;
  // The key ends within a year like every key; a repository that still proves itself keeps it going.
  const expires_on = new Date(now + 364 * 86_400_000).toISOString().slice(0, 10);
  if (!(await actorOfKey({ ...k, expires_on }, { touch: false }))) return null;
  const pass = GITHUB_PASS_PREFIX + randomBytes(32).toString("base64url");
  await db().from("github_passes").delete().eq("workspace_id", c.workspace_id).lt("expires_at", new Date(now).toISOString());
  const { error: unsaved } = await db().from("github_passes").insert({ hash: hashOf(pass), jti: claims.jti, workspace_id: c.workspace_id, key_id: c.key_id, expires_at: new Date(now + GITHUB_PASS_MINUTES * 60_000).toISOString() });
  // A proof used a second time.
  if (unsaved?.code === "23505") return null;
  if (unsaved) throw new Error("The pass could not be saved.");
  await Promise.all([
    db().from("access_keys").update({ expires_on }).eq("id", c.key_id),
    db().from("github_connections").update({ repository_id: claims.repositoryId, last_run_at: new Date(now).toISOString(), ...(branch ? { branch } : {}) }).eq("workspace_id", c.workspace_id),
  ]);
  return { pass, expiresIn: GITHUB_PASS_MINUTES * 60 };
}

/** The Feed a pass acts for, or null. */
export async function actorForGithubPass(pass: string, now = Date.now()): Promise<FeedActor | null> {
  if (!/^zgh_[A-Za-z0-9_-]{43}$/.test(pass)) return null;
  const { data } = await db().from("github_passes").select("workspace_id, key_id, expires_at").eq("hash", hashOf(pass)).maybeSingle();
  if (!data || Date.parse(data.expires_at as string) <= now) return null;
  const k = await keyRow(Number(data.key_id));
  if (!k || k.workspace_id !== data.workspace_id) return null;
  const actor = await actorOfKey(k);
  return actor && "feed" in actor ? actor : null;
}
