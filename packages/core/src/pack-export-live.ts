// Live Workflows, dashboards and decks picked in Export as Pack (spec 0058; GLOSSARY: Pack, Workflow Template, Dashboard
// Template, Deck Template). Each is converted in memory by the function that saves a template, so it keeps and drops
// exactly what a saved template would; nothing is stored. A person picks only what those functions let them read.
import { Forbidden, Refused, type Actor } from "./actor";
import { dashboardAsTemplate, deckAsTemplate, workflowAsTemplate } from "./templates";
import { toWorkflowTemplate } from "./team-templates";
import { mayReadItem } from "./checklist-rules";
import { getGroups } from "./access";
import type { Metric, Slot, WorkflowConfig, WorkflowStep, WorkflowTemplateBody } from "./types";
import type { PackTemplateRow } from "./pack-export";

/** The picked live things, by their own ids. */
export type LiveChoice = { liveDashboards?: number[]; liveDecks?: number[]; liveWorkflows?: number[] };

/** One step of a picked live Workflow as the template holds it: the stored step it came from, and its place in the file. */
export type LiveStep = { at: number; step: WorkflowStep };

/** What the picked live things bring: a row each (with a negative id, so none meets a saved template's), the Metrics they
 * show and the Metrics those are computed from, the steps of each Workflow as stored, and what could not go in. */
export type LiveGathered = {
  rows: PackTemplateRow[];
  metricIds: number[];
  steps: Map<number, LiveStep[]>;
  owners: Map<number, string>;
  leftOut: { name: string; why: string }[];
};

const picked = (ids: unknown) => [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 50);

/** The steps of a live Workflow that a template keeps, each with the stored step it came from. A Tell step is kept with
 * its condition only (never a level or a Webhook); everything else is converted as `toWorkflowTemplate` does it. */
function workflowBody(config: WorkflowConfig, name: string, leftOut: LiveGathered["leftOut"]): { body: WorkflowTemplateBody; steps: LiveStep[] } {
  const steps: LiveStep[] = [];
  const out: unknown[] = [];
  for (const step of config.steps) {
    let made: unknown[];
    if (step.type === "tell") {
      const c = step.condition;
      if (c.kind === "at_or_above" || c.kind === "below") { leftOut.push({ name, why: "A Tell step about a level stays out: a level is never carried." }); continue; }
      made = [{ type: "tell", condition: c }];
    } else made = toWorkflowTemplate({ dueWorkingDays: config.dueWorkingDays, steps: [step] }, { forTeam: true }).steps;
    if (!made.length) continue;
    steps.push({ at: out.length, step });
    out.push(made[0]);
  }
  return { body: { dueWorkingDays: config.dueWorkingDays, steps: out as WorkflowTemplateBody["steps"] }, steps };
}

/** Converts the picked live things. One the person may not turn into a template is left out, and said. */
export async function gatherLive(actor: Actor, choice: LiveChoice, seen: ReadonlyMap<number, Metric>): Promise<LiveGathered> {
  const out: LiveGathered = { rows: [], metricIds: [], steps: new Map(), owners: new Map(), leftOut: [] };
  const needed = new Set<number>();
  const need = (slots: Slot[]) => { for (const s of slots) for (const id of s.exampleIds ?? []) if (seen.has(id)) needed.add(id); };
  const attempt = async (what: string, run: () => Promise<void>) => {
    try {
      await run();
    } catch (e) {
      if (e instanceof Forbidden) out.leftOut.push({ name: what, why: "You may not put it into a Starter Kit." });
      else if (e instanceof Refused) out.leftOut.push({ name: what, why: e.message });
      else throw e;
    }
  };
  for (const id of picked(choice.liveDashboards)) {
    await attempt(`Dashboard ${id}`, async () => {
      const t = await dashboardAsTemplate(actor, id, [], { forPack: true });
      need(t.slots);
      out.rows.push({ id: -id, kind: "dashboard", name: t.name, description: "", slots: t.slots, body: t.body, pack_key: null });
    });
  }
  for (const id of picked(choice.liveDecks)) {
    await attempt(`Deck ${id}`, async () => {
      const t = await deckAsTemplate(actor, { deckId: id, forPack: true });
      need(t.slots);
      out.rows.push({ id: -id, kind: "deck", name: t.name, description: "", slots: t.slots, body: t.body, pack_key: null });
    });
  }
  const workflowIds = picked(choice.liveWorkflows);
  if (workflowIds.length) {
    const groupIds = (await getGroups(actor.workspaceId)).filter((g) => g.members.includes(actor.personId)).map((g) => g.id);
    for (const id of workflowIds) {
      await attempt(`Workflow ${id}`, async () => {
        const t = await workflowAsTemplate(actor, id);
        // The same items as `workflowAsTemplate` keeps: only those the person reads, none kept to a Group.
        const config = { ...t.config, steps: t.config.steps.filter((s) => s.type !== "checklist" || (s.readGroup === undefined && mayReadItem(s, { id: actor.personId, role: actor.role, groupIds }, t.ownerId))) };
        const { body, steps } = workflowBody(config, t.name, out.leftOut);
        out.rows.push({ id: -id, kind: "workflow", name: t.name, description: "", slots: [], body, pack_key: null });
        out.steps.set(id, steps);
        out.owners.set(id, String(t.ownerId));
      });
    }
  }
  // What a Metric is computed from comes with it, as far as the person sees it.
  const bySlug = new Map([...seen.values()].map((m) => [m.slug, m.id]));
  for (const id of needed) {
    for (const [, slug] of String(seen.get(id)?.formula ?? "").matchAll(/\{([a-z0-9-]+)\}/g)) {
      const input = bySlug.get(slug);
      if (input !== undefined) needed.add(input);
    }
  }
  out.metricIds = [...needed];
  return out;
}
