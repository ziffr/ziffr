// Handing out the file of an Export Run (GLOSSARY: Export Run; spec 0132) without piling up files in memory. SECURITY: a file
// may be large and stays in memory until its reader has taken it, so a slot is held from before it is put together until the
// last byte is handed on, the reader goes away, or its time is up.

/** Most files held at once: for one key, for all keys of one Workspace (so that none can take every slot) and for the process. */
export const PER_KEY = 2;
export const PER_WORKSPACE = 3;
export const IN_PROCESS = 8;
/** The longest a reader may take for one file, and the longest it may take nothing. */
const DELIVERY_MS = 5 * 60_000;
const IDLE_MS = 60_000;
const CHUNK = 64 * 1024;

const held = new Map<string, number>();
let all = 0;

const count = (id: string) => held.get(id) ?? 0;
const add = (id: string, by: number) => (count(id) + by ? held.set(id, count(id) + by) : held.delete(id));

/** A slot for this key, or null when none is left; the answer gives it back and may be called more than once. */
export function takeSlot(key: number, workspaceId: string): (() => void) | null {
  const ids = [`key ${key}`, `workspace ${workspaceId}`];
  if (count(ids[0]) >= PER_KEY || count(ids[1]) >= PER_WORKSPACE || all >= IN_PROCESS) return null;
  for (const id of ids) add(id, 1);
  all += 1;
  let given = false;
  return () => {
    if (given) return;
    given = true;
    all -= 1;
    for (const id of ids) add(id, -1);
  };
}

/** The bytes as a body handed on piece by piece; `release` is called once the reader has taken the last piece, has gone
 * away, has taken nothing for `idle` ms or has had `ms` in all. Pieces are copies, so none keeps the whole file alive. */
export function heldBody(bytes: Uint8Array, release: () => void, signal?: AbortSignal, ms = DELIVERY_MS, idle = IDLE_MS): ReadableStream<Uint8Array> {
  let rest: Uint8Array | null = bytes;
  let at = 0;
  let total: NodeJS.Timeout | undefined;
  let waiting: NodeJS.Timeout | undefined;
  const end = () => {
    rest = null;
    clearTimeout(total);
    clearTimeout(waiting);
    signal?.removeEventListener("abort", end);
    release();
  };
  let stop: () => void = end;
  const wait = () => {
    clearTimeout(waiting);
    waiting = setTimeout(() => stop(), idle);
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      stop = () => { end(); controller.error(new Error("The file was not read in time.")); };
      total = setTimeout(() => stop(), ms);
      wait();
      if (signal?.aborted) end(); else signal?.addEventListener("abort", end);
    },
    pull(controller) {
      if (!rest) return controller.error(new Error("The reader went away."));
      // Asked again after the last piece: the reader has it all.
      if (at >= rest.length) { end(); return controller.close(); }
      controller.enqueue(rest.slice(at, at + CHUNK));
      at += CHUNK;
      wait();
    },
    cancel: end,
  }, { highWaterMark: 0 });
}
