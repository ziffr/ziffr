// What every part of a deck's PowerPoint file is written with (spec 0069; GLOSSARY: Deck, Slide): units, XML escaping
// and a part's links and pictures. Untrusted input: names, headlines, answers and labels are people's words. Every one
// goes through `esc` here before it reaches XML, which drops the characters XML forbids. Pure.

/** English Metric Units of a drawing's pixel on a 13.333 in wide slide. */
export const emu = (px: number): number => (Number.isFinite(px) ? Math.round(px * 9525) : 0);

/** Hundredths of a point of a drawing's pixel. */
export const hundredths = (px: number): number => (Number.isFinite(px) ? Math.round(px * 75) : 0);

// Control characters but tab, line feed and carriage return; the two non-characters; and half of a surrogate pair.
const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Words without the characters XML forbids, even escaped. */
export const clean = (words: string): string => String(words).replace(FORBIDDEN, "");

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;", "\r": "&#13;" };

/** Words as XML text or as the value of a quoted attribute. */
export const esc = (words: string): string => clean(words).replace(/[&<>"'\r]/g, (c) => ENTITIES[c]!);

/** The start of every XML part. */
export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** The namespaces of a slide, a layout and a master. */
export const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

const RELATION = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** What one slide or layout points at outside its own XML. Each answers with a relationship id, or null for something
 * the file must not carry. */
export type Links = {
  /** A link to one of this Ziffr's own pages. */
  link(href: string): string | null;
  /** A picture the drawing carries. */
  picture(src: string): string | null;
};

/** An address as a link of the file may start: http or https, without sign-in, query or fragment. */
function base(address: string | undefined): string | null {
  const url = address && URL.canParse(address) ? new URL(address) : null;
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) return null;
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

/**
 * The relationships of one part. Visibility and safety: a link goes into the file only when it is a page of the
 * Installation's own address (the drawing builds such links itself; this holds the file to it a second time), and a
 * picture only when its bytes were taken from the drawing beforehand.
 */
export function partLinks(address: string | undefined, media: ReadonlyMap<string, string>): Links & { relations(): string } {
  const own = base(address);
  const made = new Map<string, { id: string; xml: string }>();
  const relation = (type: string, target: string, external: boolean) => {
    const key = `${type} ${target}`;
    let found = made.get(key);
    if (!found) {
      // The library numbers its own "rId1" upwards; ours cannot meet them.
      const id = `rIdZ${made.size + 1}`;
      found = { id, xml: `<Relationship Id="${id}" Type="${RELATION}/${type}" Target="${esc(target)}"${external ? ' TargetMode="External"' : ""}/>` };
      made.set(key, found);
    }
    return found.id;
  };
  return {
    link(href) {
      if (!own || !URL.canParse(href)) return null;
      const url = new URL(href).href;
      return url.startsWith(`${own}/`) ? relation("hyperlink", url, true) : null;
    },
    picture(src) {
      const name = media.get(src);
      return name ? relation("image", `../media/${name}`, false) : null;
    },
    relations: () => [...made.values()].map((r) => r.xml).join(""),
  };
}
