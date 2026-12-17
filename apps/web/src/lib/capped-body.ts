// Reads a request body only up to a size (GLOSSARY: none; a plain web helper). The body comes from a browser and is untrusted:
// it is refused on its declared length before a byte is read, and while it streams past the size even when the length was
// missing or false, so a request cannot make the server hold more than `max` bytes.

/** A body larger than the size the route accepts. */
export class BodyTooLarge extends Error {
  constructor() {
    super("The request is too large.");
    this.name = "BodyTooLarge";
  }
}

/** The body's bytes, at most `max`; throws BodyTooLarge when it declares or turns out to hold more. */
export async function readCappedBody(req: Request, max: number): Promise<Uint8Array> {
  const declared = req.headers.get("content-length");
  if (declared !== null && !(Number(declared) <= max)) throw new BodyTooLarge();
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLarge();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
