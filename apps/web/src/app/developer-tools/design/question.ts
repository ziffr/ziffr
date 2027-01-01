// A question for Analyze written in the Playground (spec 0024; GLOSSARY: Analyze, Analysis Recipe, View Design): the
// starting file, and the file's name and description read and written from the two plain fields above the editor.
// Security: only the text the person is typing; the core checks the whole file again when it is added.
import { BUILT_IN_RECIPES } from "@ziffr/core/built-in-recipes";
import { designWithRecipe } from "@ziffr/core/design-files";
import type { ViewDesign } from "@ziffr/core/view-design";

/** The file a new question starts from: a real Analysis Recipe that draws with Sample Data. */
export const questionStarter = (): ViewDesign => ({
  ...designWithRecipe(BUILT_IN_RECIPES["moving-average"]),
  name: "Is it above its recent average?",
  description: "Compares each period with the mean of the last three.",
});

const parsed = (text: string): Record<string, unknown> | null => {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** The file's name and description, or null while the file cannot be read. */
export function fileWords(text: string): { name: string; description: string } | null {
  const o = parsed(text);
  const word = (v: unknown) => (typeof v === "string" ? v : "");
  return o && { name: word(o.name), description: word(o.description) };
}

/** The file with one of the two changed; an emptied description leaves the file. An unreadable file stays as it is. */
export function withFileWords(text: string, field: "name" | "description", value: string): string {
  const o = parsed(text);
  if (!o) return text;
  // A description that is new goes right under the name, where a person looks for it.
  const entries = Object.entries(o);
  if (!(field in o)) entries.splice(entries.findIndex(([k]) => k === "name") + 1, 0, [field, value]);
  const next = entries.flatMap(([k, v]) => (k !== field ? [[k, v]] : field === "description" && !value ? [] : [[k, value]]));
  return `${JSON.stringify(Object.fromEntries(next), null, 2)}\n`;
}

/** How many Metrics a question needs, in words. */
export const needs = (n: number) => `${n} ${n === 1 ? "Metric" : "Metrics"}`;
