// Handing out the file of an Export Run (GLOSSARY: Export Run; spec 0132) without piling up files in memory. SECURITY: a file
// may be large and stays in memory until its reader has taken it, so a slot is held from before it is put together until the
// last byte is handed on, the reader goes away, or its time is up.

/** Most files held at once, for one key and for the whole process. */
export const PER_KEY = 2;
export const IN_PROCESS = 6;
/** The longest a reader may take for one file. */
const DELIVERY_MS = 5 * 60_000;
const CHUNK = 64 * 1024;

const held = new Map<number, number>();
let all = 0;

/** A slot for this key, or null when it has none left; the answer gives it back and may be called more than once. */
export function takeSlot(key: number): (() => void) | null {
  const busy = held.get(key) ?? 0;
  if (busy >= PER_KEY || all >= IN_PROCESS) return null;
  held.set(key, busy + 1);
  all += 1;
  let given = false;
  return () => {
    if (given) return;
    given = true;
    all -= 1;
    const left = (held.get(key) ?? 1) - 1;
    if (left) held.set(key, left); else held.delete(key);
  };
}

/** The bytes as a body handed on piece by piece; `release` is called once they are gone. */
export function heldBody(bytes: Uint8Array, release: () => void, signal?: AbortSignal, ms = DELIVERY_MS): ReadableStream<Uint8Array> {
  let rest: Uint8Array | null = bytes;
  let timer: NodeJS.Timeout | undefined;
  const end = () => {
    rest = null;
    clearTimeout(timer);
    signal?.removeEventListener("abort", end);
    release();
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      timer = setTimeout(() => { end(); controller.error(new Error("The file was not read in time.")); }, ms);
      if (signal?.aborted) end(); else signal?.addEventListener("abort", end);
    },
    pull(controller) {
      if (!rest) return controller.error(new Error("The reader went away."));
      controller.enqueue(rest.subarray(0, CHUNK));
      rest = rest.subarray(CHUNK);
      if (!rest.length) { end(); controller.close(); }
    },
    cancel: end,
  }, { highWaterMark: 0 });
}
