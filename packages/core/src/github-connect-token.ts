// The sign-in of a connected GitHub repository (spec 0144; GLOSSARY: Feed, Feed Key). A run of the repository proves
// itself with GitHub's signed identity token; GitHub lets that token live minutes, less than a first run takes, so it
// is swapped at once for a pass of half an hour. A pass acts as the connection's own Feed Key and nothing more, so it
// only reaches /api/v1/feed, only writes that Feed's numbers, and stops when the key is revoked. No secret is kept in
// GitHub. The token is untrusted until the signature, issuer, time, audience, repository, workflow file, branch and
// event have all been checked. Refused tries are counted per network address, in the wait that Showcase Keys use.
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

/** The one file name every connection had before each got its own; accepted only for those (`shared_file`). */
const SHARED_WORKFLOW = ".github/workflows/ziffr-github-feed.yml";

/** Where a connection's workflow file goes in the repository. GitHub takes no second file of one name, so the name ends
 * in the last characters of the connection's audience: the same for this connection every time, and only hex. It lives
 * here because github-connect.ts cannot be loaded from this module (access-keys imports it). */
export const githubWorkflowPath = (audience: string) => `.github/workflows/ziffr-github-feed-${audience.slice(-12)}.yml`;
// Runs that stand on the branch. No release or tag: a tag's claims cannot show that it is on that branch.
const EVENTS = ["push", "schedule", "workflow_dispatch"];

/** Whether the run is this connection's file in this repository on the connection's branch. Another workflow file, a pull
 * request, a tag, another branch or a workflow of another repository gets nothing, whatever `id-token` rights it has. */
function isOurRun(c: GithubClaims, branch: string, paths: string[]): boolean {
  const ref = `refs/heads/${branch}`;
  return EVENTS.includes(c.event) && c.refType === "branch" && c.ref === ref && paths.some((path) => c.workflowRef === `${c.repository}/${path}@${ref}`);
}

// The only shape `prepareGithub` writes. Printable ASCII only, so a stranger's text never reaches the database otherwise.
const AUDIENCE = /^https:\/\/[\w.:[\]/~%-]+\/github\/[0-9a-f]{32}$/;
// What `github_passes.jti` holds.
const JTI = /^[!-~]{1,128}$/;
// A used proof is remembered as long as its pass. A proof living longer than that could be used again, so it is refused.
const MAX_PROOF_MS = 25 * 60_000;

/** The audience a token claims, unchecked: only used to find which connection to check it against. */
function claimedAudience(token: string): string | null {
  if (token.length > MAX_TOKEN_CHARS) return null;
  try {
    const aud = (JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { aud?: unknown }).aud;
    return typeof aud === "string" && aud.length <= 200 && AUDIENCE.test(aud) ? aud : null;
  } catch {
    return null;
  }
}

async function keyRow(id: number) {
  const { data } = await db().from("access_keys").select(KEY_ROW).eq("id", id).maybeSingle();
  return data;
}

/** This address was refused too often in the last hour. */
export class GithubPassLimited extends Error {}

type GithubPass = { pass: string; expiresIn: number };

/** Swaps a GitHub identity token for a pass. Null for every refusal, so a caller cannot tell why. `address` is the
 * connecting address the server's own proxy wrote: refused tries count against it, and past the limit nothing is read
 * (`GithubPassLimited`). Without a trusted proxy there is no address and nothing to count. */
export async function githubPass(token: unknown, deps: JwksDeps & { address?: string | null } = {}): Promise<GithubPass | null> {
  if (!deps.address) return swap(token, deps);
  // Loaded here: access-keys imports this module.
  const { wrongKeyLimit, wrongTryGate } = await import("./showcase-keys");
  const { refused, noteWrong } = await wrongTryGate(hashOf(`github-pass-address:${deps.address.slice(0, 64)}`), await wrongKeyLimit());
  if (refused) {
    await noteWrong();
    throw new GithubPassLimited();
  }
  return (await swap(token, deps)) ?? noteWrong();
}

async function swap(token: unknown, deps: JwksDeps): Promise<GithubPass | null> {
  if (typeof token !== "string") return null;
  const audience = claimedAudience(token);
  if (!audience) return null;
  const { data: c, error } = await db().from("github_connections").select("workspace_id, repository, repository_id, key_id, branch, shared_file").eq("audience", audience).maybeSingle();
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
  if (!JTI.test(claims.jti) || claims.exp * 1000 - now > MAX_PROOF_MS) return null;
  if (claims.repository.toLowerCase() !== (c.repository as string).toLowerCase()) return null;
  if (c.repository_id !== null && Number(c.repository_id) !== claims.repositoryId) return null;
  const paths = [githubWorkflowPath(audience), ...(c.shared_file ? [SHARED_WORKFLOW] : [])];
  if (!isOurRun(claims, c.branch as string, paths)) return null;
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
    db().from("github_connections").update({ repository_id: claims.repositoryId, last_run_at: new Date(now).toISOString() }).eq("workspace_id", c.workspace_id),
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
