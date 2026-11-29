// The Widget Template file format, ziffr.widget-template/1 (GLOSSARY: Widget Template, Slot): the format lives in
// @ziffr/pack (MIT), so a creator checks a file exactly as Ziffr does; this module adds how a checked file becomes
// what a Widget Template stores.
import type { WidgetTemplateFile } from "@ziffr/pack/widget-template-file";
import type { ViewDesign } from "@ziffr/pack/view-design";
import { templateSlots, templateWidgetSettings } from "./dashboard-template-file";
import type { WidgetTemplate } from "./types";

export * from "@ziffr/pack/widget-template-file";

/** What a stored Widget Template takes from its file: the view and size are columns of their own, unlike a dashboard's
 * widgets. */
export type StoredWidgetTemplate = Pick<WidgetTemplate, "view" | "slots" | "body" | "w" | "h">;

/** A checked Widget Template file as a Widget Template stores it. Null when its View Design is not among `designs`. */
export function widgetTemplateFromFile(t: WidgetTemplateFile, designs: ReadonlyMap<string, ViewDesign> = new Map()): StoredWidgetTemplate | null {
  const settings = templateWidgetSettings(t.widget.settings, designs);
  if (!settings) return null;
  const { view, slots: metricSlots, title, w, h } = t.widget;
  return { view, slots: templateSlots(t.slots), body: { metricSlots, settings, title: title ?? null }, w, h };
}
