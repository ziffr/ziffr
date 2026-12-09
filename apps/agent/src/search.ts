// The docs search behind the search_docs tool: an in-memory SQLite FTS5 index over the published-docs chunks, built when the
// service starts from build/chunks.json. Full-text only, no vectors (spec 0099).
import { DatabaseSync } from "node:sqlite";
import type { Chunk } from "./chunks.ts";

/** One search hit as the model sees it. */
export interface SearchHit { path: string; heading: string; text: string }

/** Builds the index from chunks. */
export function buildIndex(chunks: readonly Chunk[]): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE VIRTUAL TABLE docs USING fts5(path UNINDEXED, heading, text, tokenize = 'porter unicode61')");
  const ins = db.prepare("INSERT INTO docs (path, heading, text) VALUES (?,?,?)");
  for (const c of chunks) ins.run(c.path, c.heading, c.text);
  return db;
}

/** Turns free text into a safe FTS5 query (every word quoted, joined by OR), so visitor text can never be query syntax. */
export function toFtsQuery(q: string): string | null {
  const words = (q.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).slice(0, 12);
  return words.length ? words.map((w) => `"${w}"`).join(" OR ") : null;
}

/** The best `limit` chunks (at most 3) for a query, each cut to `maxChars` so a result stays near 3k tokens. */
export function searchDocs(db: DatabaseSync, query: string, limit = 3, maxChars = 12_000): SearchHit[] {
  const fts = toFtsQuery(query);
  if (!fts) return [];
  const rows = db.prepare("SELECT path, heading, text FROM docs WHERE docs MATCH ? ORDER BY bm25(docs, 0, 4, 1) LIMIT ?").all(fts, Math.min(limit, 3)) as unknown as SearchHit[];
  return rows.map((r) => ({ path: r.path, heading: r.heading, text: r.text.slice(0, maxChars) }));
}
