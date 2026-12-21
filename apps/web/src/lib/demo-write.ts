import "server-only";
// A visitor's change to the demo (GLOSSARY: Demo Mode; spec 0051): the one wrapper a server action that the demo opens
// (`open` or `limited` in packages/core/src/demo-changes.ts) runs its work in. In the demo, with the setting in effect, it
// counts the change once against the write budget (`checkDemoBudget`: per address, network, visit and demo) and runs the work
// under the visit's scope, so the database lets its writes through for a demo visit of the current Generation and for no one
// else. Anywhere else, and in the demo where the action is not open or the setting is off, it runs the work as it always
// was: the database then refuses the demo as before. The words are checked by the core where it saves them
// (`demo-visitor-words.ts`).
import { cookies, headers } from "next/headers";
import { DemoReadOnly, DemoStale } from "@ziffr/core/demo";
import { checkDemoBudget, type DemoRequester } from "@ziffr/core/demo-budget";
import { demoAllows } from "@ziffr/core/demo-changes";
import { chargeCreation } from "@ziffr/core/demo-creation";
import { visitingDemo } from "@ziffr/core/demo-visiting";
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { attempt } from "./action-result";
import { DEMO_GENERATION_COOKIE, DEMO_VISIT_COOKIE, visitIdOf } from "./demo-visit-cookie";
import { currentActor } from "./viewer";

/** Runs a server action's work as the demo's rules ask: see the module's comment. `operation` is the action's key in
 * demo-changes.ts ("canvas-actions:placeWidget"); an action that is not open there gets no visit's scope. */
// uncached: runs a write for the visitor, per call
export async function asVisitor<T>(operation: string, work: (who: DemoRequester | null) => Promise<T>): Promise<T> {
  const actor = await currentActor();
  if (actor.workspaceId !== DEMO_WORKSPACE_ID || !demoAllows(operation)) return work(null);
  const jar = await cookies();
  const visit = visitIdOf(jar.get(DEMO_VISIT_COOKIE)?.value);
  if (!visit) throw new DemoReadOnly();
  // The Generation the page was drawn in comes with the change; without one (a page that never drew the demo bar) the
  // change is refused as stale rather than written into a demo the visitor has not seen.
  const generation = Number(jar.get(DEMO_GENERATION_COOKIE)?.value);
  if (!Number.isSafeInteger(generation) || generation < 0) throw new DemoStale();
  // `who` is handed to the work too: the one change that needs the visitor's network address (taking a Snapshot) asks for it.
  const who: DemoRequester = { visitId: visit, headers: await headers() };
  await checkDemoBudget(actor, who);
  // The address's and network's share of what this action makes (spec 0051, final review D2) is counted inside the visit's scope
  // (the shares act only in one), before the work writes anything.
  return visitingDemo({ generation, visit }, async () => { await chargeCreation(actor, who, operation); return work(who); }, who);
}

/** `attempt` (a refusal answered as words) around `asVisitor`: how an opened server action is written. */
export function attemptAsVisitor<T>(operation: string, work: (who: DemoRequester | null) => Promise<T>) {
  return attempt(() => asVisitor(operation, work));
}
