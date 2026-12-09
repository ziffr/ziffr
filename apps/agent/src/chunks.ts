// Splits published docs into chunks for the search index: one chunk per heading section, long sections cut at paragraph
// borders, each of about 3k tokens at most so a search result stays small (spec 0099).

/** One searchable piece of a published doc. */
export interface Chunk {
  /** Repository-relative path of the source file. */
  path: string;
  /** The heading the chunk sits under (or the file's title). */
  heading: string;
  /** The text. */
  text: string;
}

/** The most characters a chunk may have (about 3k tokens). */
export const CHUNK_MAX_CHARS = 12_000;

/** Cuts a long text at blank lines into pieces of at most `max` characters (a single longer paragraph is cut hard). */
function cutParagraphs(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const para of text.split(/\n{2,}/)) {
    if (cur && cur.length + para.length + 2 > max) {
      out.push(cur);
      cur = "";
    }
    if (para.length > max) {
      for (let i = 0; i < para.length; i += max) out.push(para.slice(i, i + max));
    } else cur = cur ? `${cur}\n\n${para}` : para;
  }
  if (cur) out.push(cur);
  return out;
}

/** Removes HTML comments: the docs keep source-path notes in them that are for maintainers, not for visitors. */
export function stripComments(markdown: string): string {
  return markdown.replace(/<!--[\s\S]*?-->/g, "");
}

/** Splits one markdown file into chunks by its `#`/`##`/`###` headings (code fences are not split). */
export function chunkMarkdown(path: string, markdown: string): Chunk[] {
  const chunks: Chunk[] = [];
  let heading = path.split("/").pop() ?? path;
  let buf: string[] = [];
  let fenced = false;
  const flush = (): void => {
    const body = buf.join("\n").trim();
    buf = [];
    if (!body) return;
    for (const piece of cutParagraphs(body, CHUNK_MAX_CHARS)) chunks.push({ path, heading, text: piece });
  };
  for (const line of stripComments(markdown).split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    const h = !fenced && /^(#{1,3})\s+(.+?)\s*$/.exec(line);
    if (h) {
      flush();
      heading = h[2];
    }
    buf.push(line);
  }
  flush();
  return chunks;
}
