// The Widget Template file format, ziffr.widget-template/1 (GLOSSARY: Widget Template, Slot, Pack): one widget with its
// view, settings, words and size, the Metrics left open as Slots. A widget of a file is what a Dashboard Template's
// widget is, without a place on the grid, and is held to the same checks. The schema below is the only definition,
// checked wherever such a file is read; docs/reference is generated from it.
// Security: only settings a template keeps are fields here (no Free Layout documents, no periods or rows of one
// Workspace's data), every word is plain text, and a View Design is checked as any other design.
import { checkFormat, parseJson, type FormatCheck, type Schema } from "./json-check.js";
import { plainText } from "./file-text.js";
import { checkTemplateWidget, refusedOutsidePack, TEMPLATE_SLOTS, WIDGET_DEFS, WIDGET_FIELDS, type At, type TemplateWidgetFile } from "./dashboard-template-file.js";
import { VIEW_DESIGN_SCHEMA } from "./view-design.js";

/** The format this Ziffr writes; it reads every version in `WIDGET_TEMPLATE_FORMATS`. */
export const WIDGET_TEMPLATE_FORMAT = "ziffr.widget-template/1";
/** Every Widget Template file format Ziffr ever published, oldest first. */
export const WIDGET_TEMPLATE_FORMATS = [WIDGET_TEMPLATE_FORMAT] as const;
/** The exact limits a Widget Template file is held to. Its Slots, words and View Design are held to the limits they
 * have in a Dashboard Template. */
export const WIDGET_TEMPLATE_LIMITS = { bytes: 131_072, depth: 16, name: 80, description: 300 } as const;

/** A Widget Template as a file (GLOSSARY: Widget Template), in the newest format. */
export type WidgetTemplateFile = {
  format: typeof WIDGET_TEMPLATE_FORMAT;
  name: string;
  description?: string;
  slots: { label: string; multiple?: boolean; suggests?: string }[];
  /** The widget itself: it has a size, and no place until someone adds it to a dashboard. */
  widget: Omit<TemplateWidgetFile, "x" | "y">;
};

const L = WIDGET_TEMPLATE_LIMITS;

/** The JSON Schema of ziffr.widget-template/1: the one definition the checks run and docs/reference is generated from. */
export const WIDGET_TEMPLATE_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.widget-template-1.json",
  title: "Ziffr Widget Template (ziffr.widget-template/1)",
  description: "A starting point for one widget: its view, settings, words and size, with the Metrics left open as Slots. It holds no code.",
  type: "object",
  properties: {
    format: { const: WIDGET_TEMPLATE_FORMAT, description: "The format and its version." },
    name: { ...plainText(L.name), minLength: 1 },
    description: plainText(L.description),
    slots: TEMPLATE_SLOTS,
    widget: {
      type: "object",
      description: "The widget, as one of a Dashboard Template without a place on the grid.",
      properties: {
        ...WIDGET_FIELDS,
        w: { type: "integer", minimum: 1, maximum: 12, description: "Its width on the 12-column grid." },
        h: { type: "integer", minimum: 2, maximum: 24, description: "Its height in rows." },
      },
      required: ["view", "slots", "w", "h"],
      additionalProperties: false,
    },
  },
  required: ["format", "name", "slots", "widget"],
  additionalProperties: false,
  $defs: WIDGET_DEFS,
};

/** The keys of the Pack items a Widget Template names: the Metric Catalog entries its Slots suggest, the View Design it
 * is drawn with. A template outside a Pack may name none. */
export function widgetTemplateReferences(t: WidgetTemplateFile): { metrics: { path: string; key: string }[]; views: { path: string; key: string }[] } {
  const design = t.widget.settings?.design;
  return {
    metrics: t.slots.flatMap((s, i) => (s.suggests ? [{ path: `slots[${i}].suggests`, key: s.suggests }] : [])),
    views: typeof design === "string" ? [{ path: "widget.settings.design", key: design }] : [],
  };
}

/** Checks a Widget Template file's text on its own, outside a Pack, where it can name no other item. */
export function checkWidgetTemplateFile(textIn: string): FormatCheck<WidgetTemplateFile> {
  const parsed = parseJson(textIn, { maxBytes: L.bytes, maxDepth: L.depth });
  if (!parsed.ok) return parsed;
  const res = checkWidgetTemplateFileValue(parsed.value, parsed.lines);
  if (!res.ok) return res;
  return refusedOutsidePack(res, Object.values(widgetTemplateReferences(res.value)).flat(), parsed.lines);
}

/** Checks a Widget Template file already read from JSON; which Pack items it names is checked by its Pack. */
export function checkWidgetTemplateFileValue(value: unknown, lines: Map<string, number> = new Map(), schema: Schema = WIDGET_TEMPLATE_SCHEMA, designSchema: Schema = VIEW_DESIGN_SCHEMA): FormatCheck<WidgetTemplateFile> {
  const meaning = (t: WidgetTemplateFile, at: At) => {
    // A Section is a part of a dashboard's layout, not a widget of its own: only a Dashboard Template holds one.
    if (t.widget.view === "section") at("widget.view", "is “section”, which only a Dashboard Template can hold.");
    else checkTemplateWidget(t.widget, t.slots.length, "widget", at, designSchema);
  };
  return checkFormat({ family: "ziffr.widget-template", reads: WIDGET_TEMPLATE_FORMATS, schema, meaning }, value, lines);
}
