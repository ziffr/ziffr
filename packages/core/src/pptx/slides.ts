// Finding the slides of an uploaded .pptx and what stands on them (spec 0118, ticket 1). Only slides are read: speaker
// notes, layouts and masters are never changed. Everything found here is untrusted text from the file.

import { readPart, type Parts } from "./package";
import { all, child, children, parseXml, path, PptxRefused, type Element } from "./xml";

/** A relationship of a part: where it points (a part name) or, when `external`, an address that is never followed. */
export type Relation = { type: string; target: string; external: boolean };

/** The folder-and-file name of a relationship target seen from the part that names it. */
function resolveTarget(from: string, target: string): string {
  const steps = target.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const step of target.split("/")) {
    if (step === "..") steps.pop();
    else if (step && step !== ".") steps.push(step);
  }
  return steps.join("/");
}

/** The name of the part that holds the relationships of a part. */
export function relationsName(part: string): string {
  const slash = part.lastIndexOf("/") + 1;
  return `${part.slice(0, slash)}_rels/${part.slice(slash)}.rels`;
}

/** The relationships of a part by id. */
export function relations(parts: Parts, part: string): Map<string, Relation> {
  const source = readPart(parts, relationsName(part));
  const found = new Map<string, Relation>();
  if (!source) return found;
  for (const r of all(parseXml(source), "rel:Relationship")) {
    const external = r.attrs.TargetMode === "External";
    found.set(r.attrs.Id, { type: r.attrs.Type ?? "", target: external ? r.attrs.Target : resolveTarget(part, r.attrs.Target ?? ""), external });
  }
  return found;
}

/** The part names of the slides in the order they are shown. */
export function slideNames(parts: Parts): string[] {
  const source = readPart(parts, "ppt/presentation.xml");
  const types = readPart(parts, "[Content_Types].xml");
  if (!source || !types || !/presentationml\.(presentation|slideshow|template)\.main/.test(types)) throw new PptxRefused("not-a-pptx");
  if ([...parts.keys()].some((name) => /vbaProject|\/activeX\//i.test(name))) throw new PptxRefused("unsafe");
  const rels = relations(parts, "ppt/presentation.xml");
  return all(parseXml(source), "p:sldId").map((s) => rels.get(s.attrs["r:id"])?.target ?? "");
}

/** One shape, table, chart, picture or object on a slide; `fallback` marks one that the file holds twice. */
export type Shape = { element: Element; fallback: boolean };

const SHAPES = new Set(["p:sp", "p:graphicFrame", "p:pic", "p:cxnSp", "p:contentPart"]);

/** The shape's id, as a place names it. */
function shapeId(shape: Element): string | undefined {
  const properties = shape.children.find((c) => child(c, "p:cNvPr"));
  return child(properties, "p:cNvPr")?.attrs.id;
}

/** Every shape of a slide by its id, groups opened; a null stands for an id used twice. */
export function shapesOf(slide: Element): Map<string, Shape | null> {
  const found = new Map<string, Shape | null>();
  const walk = (container: Element, fallback: boolean) => {
    for (const element of container.children) {
      if (element.name === "p:grpSp") walk(element, fallback);
      else if (element.name === "mc:AlternateContent") {
        // The newer form is what PowerPoint shows; an older copy beside it would keep the old text.
        const choice = child(element, "mc:Choice");
        if (choice) walk(choice, fallback || Boolean(child(element, "mc:Fallback")));
      } else if (SHAPES.has(element.name)) {
        const id = shapeId(element);
        if (id !== undefined) found.set(id, found.has(id) ? null : { element, fallback });
      }
    }
  };
  const tree = path(slide, "p:cSld", "p:spTree");
  if (tree) walk(tree, false);
  return found;
}

/** The paragraphs of a shape's text, or of one cell of its table. */
export function paragraphsOf(shape: Element, cell?: { row: number; column: number }): Element[] {
  if (!cell) return children(child(shape, "p:txBody"), "a:p");
  const table = path(shape, "a:graphic", "a:graphicData", "a:tbl");
  const found = children(children(table, "a:tr")[cell.row], "a:tc")[cell.column];
  return children(child(found, "a:txBody"), "a:p");
}
