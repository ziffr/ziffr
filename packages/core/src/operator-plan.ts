// The Plan check of an operator import (GLOSSARY: Plan, Workspace Limit, Workspace Allowance, People Allowance, Guest Allowance; spec 0111,
// ticket 8): before anything is written, what the file holds is set against what the customer's Organisation may hold on its paid Plan,
// and a file that does not fit is refused in plain words. Only counts pass through here: no name, no value, no address of the file is
// kept or returned. The Raw Record allowance is not checked: an import writes values, never Raw Records (those come from Feeds), and
// the Workspace it makes does not exist yet for an operator to raise it.
import { createReadStream } from "node:fs";
import { db } from "./db";
import { readVerifiedWorkspaceExport } from "./workspace-export-file";
import { importLimits, ImportProblem } from "./workspace-import";
import { refreshWorkspaceAllowance } from "./workspace-allowance";
import { refreshPeopleAllowance } from "./people-allowance";
import { refreshGuestAllowance } from "./guest-allowance";

/** What one file holds that a Plan limits: Metrics, and the addresses of the people it brings (not the importer), as the people and the Guests. */
export type FileCounts = { metrics: number; people: string[]; guests: string[] };

/** What the customer's Organisation may hold, and holds now. null is no limit. */
export type PlanNumbers = { metricsPerWorkspace: number | null; workspaces: number | null; workspacesHeld: number; people: number | null; peopleHeld: number; guests: number | null; guestsHeld: number };

/** Counts a Workspace file by a pass over it (the reader checks its digest and sizes as the import does). `importerAddress` is left out of the people. */
export async function readFileCounts(path: string, importerAddress: string | null): Promise<FileCounts> {
  const out: FileCounts = { metrics: 0, people: [], guests: [] };
  const seen = new Set<string>();
  for await (const { record } of readVerifiedWorkspaceExport(() => createReadStream(path), importLimits())) {
    if (record.kind === "metric") out.metrics += 1;
    else if (record.kind === "person") {
      const address = record.email.trim().toLowerCase();
      if (address === importerAddress || seen.has(address)) continue;
      seen.add(address);
      (record.role === "guest" ? out.guests : out.people).push(address);
    }
  }
  return out;
}

const held = async (fn: string, org: string): Promise<number> => {
  const { data, error } = await db().rpc(fn, { p_org: org });
  if (error || typeof data !== "number") throw new Error("The Plan could not be read.");
  return data;
};

/** What the Organisation's paid Plan allows, as the database guards read it (resolved again first, so a stale copy never refuses). */
export async function planOf(organisationId: string): Promise<PlanNumbers> {
  const [workspaces, people, guests] = [await refreshWorkspaceAllowance(organisationId), await refreshPeopleAllowance(organisationId), await refreshGuestAllowance(organisationId)];
  const { data, error } = await db().from("organisations").select("workspace_metrics_limit").eq("id", organisationId).maybeSingle();
  if (error || !data) throw new Error("The Plan could not be read.");
  return {
    metricsPerWorkspace: (data.workspace_metrics_limit as number | null) ?? null,
    workspaces, workspacesHeld: await held("organisation_workspace_count", organisationId),
    people, peopleHeld: await held("organisation_people_count", organisationId),
    guests, guestsHeld: await held("organisation_guest_count", organisationId),
  };
}

const n = (x: number) => x.toLocaleString("en-US");
const s = (x: number) => (x === 1 ? "" : "s");

/** The plain reasons a Plan cannot hold the files (none: it can). Counts only, and a Workspace is named by its place in the list, never by its name. */
export function planProblems(plan: PlanNumbers, files: FileCounts[]): string[] {
  const out: string[] = [];
  if (plan.workspaces !== null && plan.workspacesHeld + files.length > plan.workspaces) {
    out.push(`The Plan holds ${n(plan.workspaces)} Workspace${s(plan.workspaces)}, the customer has ${n(plan.workspacesHeld)} and the file adds ${n(files.length)}.`);
  }
  if (plan.metricsPerWorkspace !== null) {
    files.forEach((f, i) => {
      if (f.metrics > plan.metricsPerWorkspace!) out.push(`The Plan holds ${n(plan.metricsPerWorkspace!)} Metric${s(plan.metricsPerWorkspace!)} in a Workspace, and ${files.length > 1 ? `Workspace ${i + 1} of the file` : "the file"} holds ${n(f.metrics)}.`);
    });
  }
  const people = new Set(files.flatMap((f) => f.people));
  if (plan.people !== null && plan.peopleHeld + people.size > plan.people) out.push(`The Plan holds ${n(plan.people)} people, the customer has ${n(plan.peopleHeld)} and the file brings ${n(people.size)}.`);
  const guests = new Set(files.flatMap((f) => f.guests).filter((g) => !people.has(g)));
  if (plan.guests !== null && plan.guestsHeld + guests.size > plan.guests) out.push(`The Plan holds ${n(plan.guests)} Guest${s(plan.guests)}, the customer has ${n(plan.guestsHeld)} and the file brings ${n(guests.size)}.`);
  return out;
}

/** The sentence that ends a refusal: what to do. */
const SET_THE_PLAN = "Nothing was imported. Set the customer's Plan first (Ziffr Cloud does that), then import again.";

/** Refuses, in plain words and before anything is written, a set of files the Organisation's Plan cannot hold. Returns the Plan it checked. */
export async function assertPlanHolds(organisationId: string, files: FileCounts[]): Promise<PlanNumbers> {
  const plan = await planOf(organisationId);
  const problems = planProblems(plan, files);
  if (problems.length) throw new ImportProblem(`${problems.join(" ")} ${SET_THE_PLAN}`);
  return plan;
}
