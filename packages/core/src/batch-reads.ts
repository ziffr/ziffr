// Settings reads shared by the values of one batch (GLOSSARY: Feed, Observation). Every value a Feed sends is checked
// like any other, and each check read the same rows again: the Workspace, its people, its Tokens, its Metrics. A batch
// of 500 values made some 20,000 queries and outlived the proxy's timeout. Within a batch such a read is now kept for
// BATCH_READ_MS and then made again, so what a permission check sees is never more than that old (about the gap between
// a check and its write). Only rows the batch itself does not write may be read through here: never values, period
// states, prompts or counters. Outside a batch nothing is kept.
import { AsyncLocalStorage } from "node:async_hooks";

/** How long a read is kept inside a batch before it is made again. */
export const BATCH_READ_MS = 2000;

const scope = new AsyncLocalStorage<Map<string, { at: number; value: Promise<unknown> }>>();

/** Runs a batch whose values share their settings reads. */
export function withBatchReads<R>(work: () => Promise<R>): Promise<R> {
  return scope.run(new Map(), work);
}

/** The read kept under `key` for this batch, or `read` itself outside one. The key names everything the answer depends on. A read that fails is not kept. */
export function batchRead<R>(key: string, read: () => Promise<R>): Promise<R> {
  const kept = scope.getStore();
  if (!kept) return read();
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < BATCH_READ_MS) return hit.value as Promise<R>;
  const entry = { at: Date.now(), value: read() };
  const value = entry.value;
  kept.set(key, entry);
  // Aged out rather than removed: the API coverage check takes any call named `delete` for a write to the database.
  value.catch(() => { entry.at = 0; });
  return value;
}
