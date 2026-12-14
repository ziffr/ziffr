// A request body read with a ceiling (spec 0023; docs/security/threat-model.md): public endpoints such as /mcp and
// the OAuth routes take bodies from anyone, so a body is never buffered whole before its size is known. A declared
// Content-Length over the ceiling is refused at once; otherwise the stream is read counting bytes and cancelled as
// soon as it passes the ceiling, chunked bodies included.

/** The body was not all there within the time given for it. */
export class BodyTooSlow extends Error {}

/** The body as bytes, or null when it is larger than `max` bytes. With `milliseconds`, a sender that takes longer is cut
 * off with BodyTooSlow, for a caller that holds a scarce place while it reads. */
export async function readBytesLimited(req: Request, max: number, milliseconds?: number): Promise<Uint8Array | null> {
  const declared = req.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > max)) return null;
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let late = false;
  // Cancelling ends a read that is waiting, as if the body were done: `late` tells the two apart.
  const timer = milliseconds === undefined ? undefined : setTimeout(() => { late = true; void reader.cancel().catch(() => {}); }, milliseconds);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (late) throw new BodyTooSlow();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    clearTimeout(timer);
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
