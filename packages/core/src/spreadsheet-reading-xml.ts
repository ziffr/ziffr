// A forward-only scan over the XML parts of a Spreadsheet Source file (spec 0147). The parts are untrusted: each
// character is looked at once, so a tag that is never closed costs nothing extra.

/** One tag: its name without the namespace prefix, its attributes as written, and whether it opens, closes or both. */
export type Tag = { name: string; attributes: string; closing: boolean; empty: boolean };

/** A part as text. UTF-16 parts are decoded as the parser decodes them, so that no check can be passed by re-encoding. */
export function partText(bytes: Uint8Array | undefined): string {
  if (!bytes) return "";
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

const withoutComments = (xml: string): string => {
  let out = "";
  let at = 0;
  for (;;) {
    const open = xml.indexOf("<!--", at);
    const close = open < 0 ? -1 : xml.indexOf("-->", open + 4);
    if (close < 0) return at === 0 ? xml : out + xml.slice(at);
    out += xml.slice(at, open);
    at = close + 3;
  }
};

/** Every complete tag of a part, in order. A ">" inside a quoted attribute does not end its tag. */
export function* tags(part: string): Generator<Tag> {
  const xml = withoutComments(part);
  const unmatched = new Set<string>();
  let open = xml.indexOf("<");
  while (open >= 0) {
    let at = open + 1;
    let end = -1;
    for (; at < xml.length; at++) {
      const ch = xml[at]!;
      if (ch === ">") {
        end = at;
        break;
      }
      if (ch === "<") break;
      if ((ch === '"' || ch === "'") && !unmatched.has(ch)) {
        const close = xml.indexOf(ch, at + 1);
        if (close < 0) unmatched.add(ch);
        else at = close;
      }
    }
    if (end < 0) {
      open = at < xml.length ? at : -1;
      continue;
    }
    const closing = xml[open + 1] === "/";
    const empty = xml[end - 1] === "/";
    const body = xml.slice(open + (closing ? 2 : 1), empty ? end - 1 : end);
    const space = body.search(/\s/);
    const full = space < 0 ? body : body.slice(0, space);
    yield { name: full.slice(full.lastIndexOf(":") + 1), attributes: space < 0 ? "" : body.slice(space), closing, empty };
    open = xml.indexOf("<", end + 1);
  }
}

const patterns = new Map<string, RegExp>();

/** The value of an attribute, by its name as written. */
export function attribute(attributes: string, name: string): string | undefined {
  let pattern = patterns.get(name);
  if (!pattern) patterns.set(name, (pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)));
  const found = pattern.exec(attributes);
  return found?.[1] ?? found?.[2];
}
