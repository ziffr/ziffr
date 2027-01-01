// GLOSSARY: Widget Template, View, Finding. How the Pool and Browse templates group the built-in templates.
import { ChartColumn, ChartLine, Newspaper } from "lucide-react";
import { TEMPLATE_QUESTION, planIncludesAnalysis } from "@ziffr/core/analyses-list";
import type { CanvasData } from "@ziffr/core/types";
import { OFFERED_TEMPLATES, type TemplateDef } from "@/views/templates";

/** The groups of built-in templates, in the order they are listed. */
export const TEMPLATE_GROUPS: { kind: TemplateDef["kind"]; title: string; icon: typeof ChartLine }[] = [
  { kind: "metric", title: "Views", icon: ChartLine },
  { kind: "analysis", title: "Analyses", icon: ChartColumn },
  { kind: "story", title: "Findings", icon: Newspaper },
];

/** Built-in templates offered on a canvas: one that works out an Analysis only where the plan includes its question. */
export const builtinTemplates = (plan?: CanvasData["plan"]) => OFFERED_TEMPLATES.filter((t) => !plan || !TEMPLATE_QUESTION[t.id] || planIncludesAnalysis(TEMPLATE_QUESTION[t.id], plan));
