// The Workspace a Starter Kit goes into (GLOSSARY: Pack, Workspace, Trial Workspace, Workspace Allowance; spec 0072): how
// many more Workspaces the person may make, and the new one for a kit. The answer is counts and the way to a bigger plan,
// about the person's own room only: nothing of any Workspace's content. The one name in it is that of an Organisation
// the person administers (or the one about to start for them), when the new Workspace would not join the current one's.
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { refuseNewWorkspaceInDemoOnly } from "./demo-only";
import { leftUnmarked } from "./first-steps";
import { limitHelp } from "./limit-help";
import type { LimitHelp } from "./limit-words";
import { assertNotMadeUp, isMadeUp } from "./made-up-person";
import { newWorkspacePlacement } from "./new-workspace-placement";
import { organisationOfWorkspaceId } from "./organisations";
import { createWorkspace } from "./page-data";
import { organisationHasPaidPlan } from "./paid-plan";
import { refuseNewWorkspaceInShowcaseOnly } from "./showcase-switch";
import { DEMO_WORKSPACE_ID } from "./team";
import { newWorkspaceOffer, TRIAL_WORKSPACES, trialSettingsInEffect } from "./trials";
import { resolveWorkspaceAllowance } from "./workspace-allowance";
import { assertMayOwnDefault, DefaultWorkspaceTaken, oneDefaultPerPerson } from "./workspace-limits";

/** What the question "Where should it go?" shows: how many more Workspaces the person may make (null: no limit to
 * name), with none left the way to more, and the Organisation it would join where that is not the current one's. */
export type KitWorkspaceOffer = { more: number | null; help: LimitHelp | null; organisation: string | null };

/** Whether this actor is asked at all: an Owner or Admin in person, outside the demo, where Ziffr takes new Workspaces.
 * Never an Access Key: making a Workspace is the person's own act. */
function asks(actor: Actor): boolean {
  if ((actor as { key?: unknown }).key || actor.workspaceId === DEMO_WORKSPACE_ID) return false;
  if (actor.role !== "owner" && actor.role !== "admin") return false;
  try {
    refuseNewWorkspaceInDemoOnly();
    refuseNewWorkspaceInShowcaseOnly();
  } catch {
    return false;
  }
  return true;
}

/** Where a new Workspace would go, and how many more fit; the rules are those `createWorkspace` applies, which checks
 * again. */
async function placeOf(actor: Actor): Promise<{ more: number | null; organisationId?: string; into?: { id?: string; name: string } }> {
  const placement = await newWorkspacePlacement(actor.personId);
  if (placement.kind === "full") return { more: 0 };
  let organisationId: string | undefined;
  let into: { id?: string; name: string } | undefined;
  if (placement.kind === "new") into = { name: placement.name };
  if (placement.kind === "one") into = placement.organisation;
  if (placement.kind === "pick") {
    // The Organisation of the Workspace the person is in, when they may put one there.
    const here = (await organisationOfWorkspaceId(actor.workspaceId)).id;
    into = placement.organisations.find((o) => o.id === here) ?? placement.organisations.find((o) => o.id === placement.preselected);
  }
  organisationId = into?.id;
  if ((await newWorkspaceOffer(actor.personId, organisationId)).refused) return { more: 0, organisationId, into };
  const paid = organisationId ? await organisationHasPaidPlan(organisationId) : false;
  const trials = await trialSettingsInEffect();
  if (trials && !paid) {
    const { data, error } = await db().rpc("trial_workspace_place", { p_person: actor.personId, p_max: trials.max });
    if (error || !data) throw new Error("Whether you can make a Workspace could not be read.");
    return { more: Math.max(0, TRIAL_WORKSPACES - (data as { holds: number }).holds), organisationId, into };
  }
  if (!paid && (await oneDefaultPerPerson())) {
    try {
      await assertMayOwnDefault(actor.personId);
    } catch (e) {
      if (e instanceof DefaultWorkspaceTaken) return { more: 0, organisationId, into };
      throw e;
    }
    return { more: 1, organisationId, into };
  }
  const allowance = organisationId ? await resolveWorkspaceAllowance(organisationId) : null;
  if (allowance === null) return { more: null, organisationId, into };
  const { data: count, error } = await db().rpc("organisation_workspace_count", { p_org: organisationId });
  if (error || typeof count !== "number") throw new Error("The Workspaces could not be counted.");
  return { more: Math.max(0, allowance - count), organisationId, into };
}

/** The question's numbers for this actor, or null where they are not asked and the kit goes into this Workspace. */
export async function kitWorkspaceOffer(actor: Actor): Promise<KitWorkspaceOffer | null> {
  if (!asks(actor) || (await isMadeUp(actor))) return null;
  const { more, into } = await placeOf(actor);
  if (more === 0) return { more, help: await limitHelp(actor), organisation: null };
  const elsewhere = into && into.id !== (await organisationOfWorkspaceId(actor.workspaceId)).id;
  return { more, help: null, organisation: elsewhere ? into.name : null };
}

/** Makes the Workspace a Starter Kit is set up in and returns its id; the person is its Owner. The name comes from the
 * browser and is checked here. A press after another takes up the still empty Workspace the first one made; two at the same moment
 * are not held apart and can make two. */
export async function makeKitWorkspace(actor: Actor, name: unknown): Promise<string> {
  if (!asks(actor)) throw new Forbidden();
  await assertNotMadeUp(actor, "make a Workspace");
  const title = typeof name === "string" ? name.trim().slice(0, 80) : "";
  if (!title) throw new Refused("Give the Workspace a name.");
  const { organisationId } = await placeOf(actor);
  const made = await leftUnmarked(actor.personId, title, organisationId, actor.workspaceId);
  if (made) return made;
  return createWorkspace(actor.personId, title, organisationId);
}
