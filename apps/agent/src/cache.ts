// The answer cache (spec 0099): common questions are answered from a stored answer with no model call. Only a first question
// with no history is cached, and entries are dropped when the digest changes.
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

/** Stores an answer for a question. */
export function cachePut(db: DatabaseSync, question: string, answer: string, hash: string, nowMs: number): void {
  db.prepare("INSERT INTO answer_cache (key, answer, digest_hash, ts) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET answer = excluded.answer, digest_hash = excluded.digest_hash, ts = excluded.ts")
    .run(normalise(question), answer, hash, nowMs);
}

/** Drops every stored answer made from another digest (run at start). */
export function cacheDropStale(db: DatabaseSync, hash: string): number {
  return Number(db.prepare("DELETE FROM answer_cache WHERE digest_hash != ?").run(hash).changes);
}
