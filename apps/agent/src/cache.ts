// The answer cache (spec 0099): common questions are answered from a stored answer with no model call. Only a first question
// with no history is looked up, entries come only from the offline file, and are dropped when the digest changes.
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { normalise } from "./guard.ts";

/** A short hash of the digest text; a stored answer is only valid for the digest it was made from. */
export const digestHash = (digest: string): string => createHash("sha256").update(digest).digest("hex").slice(0, 16);

/** The stored answer for a question, or null. */
export function cacheGet(db: DatabaseSync, question: string, hash: string): string | null {
  const row = db.prepare("SELECT answer, digest_hash FROM answer_cache WHERE key = ?").get(normalise(question)) as { answer: string; digest_hash: string } | undefined;
  return row && row.digest_hash === hash ? row.answer : null;
}

/** Fills the cache from a file made offline (`pnpm build:answers`). Only questions on the allow-list are stored, and only when
 * the file was made from this digest; the live service never writes the cache, so visitor text can never poison it (spec 0099).
 * Returns how many answers were stored. */
export function cachePrefill(db: DatabaseSync, file: unknown, allowList: readonly string[], hash: string, nowMs: number): number {
  const f = file as { digestHash?: unknown; answers?: unknown } | null;
  if (!f || f.digestHash !== hash || typeof f.answers !== "object" || f.answers === null) return 0;
  const allowed = new Set(allowList.map(normalise));
  const put = db.prepare("INSERT INTO answer_cache (key, answer, digest_hash, ts) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET answer = excluded.answer, digest_hash = excluded.digest_hash, ts = excluded.ts");
  let n = 0;
  for (const [q, a] of Object.entries(f.answers as Record<string, unknown>)) {
    const key = normalise(q);
    if (typeof a !== "string" || a.length === 0 || !allowed.has(key)) continue;
    put.run(key, a, hash, nowMs);
    n++;
  }
  return n;
}

/** Drops every stored answer made from another digest (run at start). */
export function cacheDropStale(db: DatabaseSync, hash: string): number {
  return Number(db.prepare("DELETE FROM answer_cache WHERE digest_hash != ?").run(hash).changes);
}
