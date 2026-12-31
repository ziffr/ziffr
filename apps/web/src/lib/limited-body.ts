// A request body read with a ceiling (spec 0023; docs/security/threat-model.md): public endpoints such as /mcp and
// the OAuth routes take bodies from anyone, so a body is never buffered whole before its size is known. A declared
// Content-Length over the ceiling is refused at once; otherwise the stream is read counting bytes and cancelled as
// soon as it passes the ceiling, chunked bodies included.

/** The body was not all there within the time given for it. */
export class BodyTooSlow extends Error {}

/** How long a body may take: `total` in all, `idle` without a new byte, and after `grace` at least `bytesPerSecond`
 * on average. All times in milliseconds. */
export type BodyPace = { total: number; idle?: number; grace?: number; bytesPerSecond?: number };

/** The body as bytes, or null when it is larger than `max` bytes. With `pace` (a number is the time in all), a sender
 * that falls short of it is cut off with BodyTooSlow, for a caller that holds a scarce place while it reads. */
export async function readBytesLimited(req: Request, max: number, pace?: number | BodyPace): Promise<Uint8Array | null> {
  const declared = req.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > max)) return null;
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let late = false;
  const { total, idle = Infinity, grace = Infinity, bytesPerSecond = 0 } = typeof pace === "number" ? { total: pace } : pace ?? { total: Infinity };
  const start = Date.now();
  let last = start;
  const behind = () => {
    const now = Date.now();
    return now - start >= total || now - last >= idle || (now - start >= grace && size < (bytesPerSecond * (now - start)) / 1000);
  };
  // Cancelling ends a read that is waiting, as if the body were done: `late` tells the two apart.
  const timer = pace === undefined ? undefined : setInterval(() => {
    if (late || !behind()) return;
    late = true;
    void reader.cancel().catch(() => {});
  }, Math.max(5, Math.min(1000, total / 10, idle / 4, grace / 4)));
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (late) throw new BodyTooSlow();
      if (done) break;
      size += value.byteLength;
      last = Date.now();
      if (size > max) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    clearInterval(timer);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return all;
}

/** The body as text, or null when it is larger than `max` bytes. */
export async function readLimited(req: Request, max: number): Promise<string | null> {
  const bytes = await readBytesLimited(req, max);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}
