// "n/a" on a chart that was cleared because a part of its whole is missing (spec 0118, ticket 1). It goes into the
// chart's title, so it moves with the chart and no shape is added to the slide.

import { all, child, escapeXml, path, remove, setAttribute, setInner, type Element, type Splice } from "./xml";

const A = ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';

/** A title paragraph; `properties` is copied from the title's own, so it looks alike. */
const line = (text: string, properties = "", ns = "") => `<a:p${ns}>${properties}<a:r><a:t>${escapeXml(text)}</a:t></a:r></a:p>`;

/** The changes that write "n/a" into the chart's title: added below a title's text, or as the title of a chart that had
 * none. */
export function writeNotAvailable(source: string, root: Element): Splice[] {
  const chart = child(root, "c:chart")!;
  const prefix = chart.tag.slice(0, chart.tag.indexOf(":") + 1);
  const title = child(chart, "c:title");
  const tx = child(title, "c:tx");
  const rich = child(tx, "c:rich");
  if (rich) {
    const own = path(rich, "a:p", "a:pPr");
    return [{ start: rich.close, end: rich.close, with: line("n/a", own ? source.slice(own.start, own.end) : "", A) }];
  }
  // A title read from a cell becomes text of its own, so the second line has a place.
  const cached = tx ? all(tx, "c:v").map((v) => v.text).join(" ") : "";
  const text = `<${prefix}tx><${prefix}rich${A}><a:bodyPr/>${cached ? line(cached) : ""}${line("n/a")}</${prefix}rich></${prefix}tx>`;
  const deleted = child(chart, "c:autoTitleDeleted");
  const shown = deleted ? [setAttribute(source, deleted, "val", "0")] : [];
  if (!title) return [...shown, { start: chart.inner, end: chart.inner, with: `<${prefix}title>${text}<${prefix}overlay val="1"/></${prefix}title>` }];
  if (tx) return [...shown, remove(tx), { start: tx.start, end: tx.start, with: text }];
  return [...shown, setInner(source, title, text + source.slice(title.inner, title.close))];
}
