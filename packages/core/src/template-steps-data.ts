// The steps of the Automation Templates this repository ships, with the values of one person's download put in (GLOSSARY:
// Automation Template, Feed, Feed Key; spec 0043). The words are in docs/automations/template-steps.json, the single
// place; template-steps.ts is the pure code that fills them in. Nothing here holds a secret.
import data from "../../../docs/automations/template-steps.json";
import index from "../../../docs/automations/feed-templates.json";
import { triedText, type TriedEntry } from "./template-tried";
import { stepKeys, stepsOf, type StepsData, type StepValues, type TemplateSteps } from "./template-steps";

const STEPS = data as unknown as StepsData;

/** The key of a template's steps: its tool and its id (the Zapier copy blocks are one template of their own). */
export function stepsKey(tool: "n8n" | "make" | "zapier", templateId: string): string {
  return tool === "zapier" ? "zapier/custom-request" : `${tool}/${templateId}`;
}

/** The keys of every template that has steps (a test says each shipped template is among them). */
export function allStepsKeys(): string[] {
  return stepKeys(STEPS);
}

/** The steps of one template with this person's values in them, or null when the template has none. */
export function nextStepsFor(tool: "n8n" | "make" | "zapier", templateId: string, values: StepValues): TemplateSteps | null {
  const steps = stepsOf(STEPS, stepsKey(tool, templateId), values);
  return steps ? { ...steps, tried: triedLineFor(stepsKey(tool, templateId)) } : null;
}

type IndexEntry = { id: string; hash?: string | null; tried?: TriedEntry["tried"] };
const INDEX = index as unknown as { templates: IndexEntry[]; others: Record<string, TriedEntry> };

/** What the index holds about trials for one template key (`n8n/<id>`, `make/<id>`, `zapier/custom-request`); no trial when it has no entry. */
export function triedEntryFor(key: string): TriedEntry {
  const t = key.startsWith("n8n/") ? INDEX.templates.find((x) => x.id === key.slice(4)) : undefined;
  if (t) return { hash: t.hash ?? null, tried: t.tried ?? null };
  return INDEX.others[key] ?? { hash: null, tried: null };
}

/** The sentence about trials of one template, as every guide, screen and mail says it. */
export function triedLineFor(key: string): string {
  return triedText(triedEntryFor(key));
}

/** The steps data as shipped, for the test that holds the guides to it. */
export const shippedSteps = STEPS;

/** The name of the file a download of this template is saved as (none for the Zapier copy blocks). */
export function downloadFileName(tool: "n8n" | "make" | "zapier", templateId: string): string {
  return tool === "n8n" ? `ziffr-${templateId}.json` : tool === "make" ? `ziffr-make-${templateId}.blueprint.json` : "";
}
