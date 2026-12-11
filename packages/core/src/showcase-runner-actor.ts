// The Showcase service's own Runner person (GLOSSARY: Showcase; spec 0101 decision 14): the one identity the job route builds
// Showcases as. It is a profile that no one signs in as (no sign-in is ever linked to it), it is no Installation Admin, and the
// Runner (showcase-runner.ts) accepts it in place of one only as the very object made here.
// SECURITY: the proof is object identity (a WeakSet), so no request, key or stored value can stand for it. The Runner still
// checks that Showcases are switched on and acts only on the Showcase id the job row names, whose delete steps are keyed on it.
import { db } from "./db";
import type { InstallationActor } from "./installation-admins";

/** The profile id of the Runner person: not a uuid, so no sign-in or Contact can ever carry it. */
export const SHOWCASE_RUNNER_PERSON = "showcase-runner";
const issued = new WeakSet<object>();

/** Whether this very object is the Runner person made by `showcaseRunnerActor`. */
export function isShowcaseRunnerActor(actor: unknown): boolean {
  return typeof actor === "object" && actor !== null && issued.has(actor);
}

/** The Runner person, its profile made on first use. A new object each call; none can be made from outside this file. */
export async function showcaseRunnerActor(): Promise<InstallationActor> {
  const { error } = await db().from("profiles").upsert({ id: SHOWCASE_RUNNER_PERSON, name: "Showcase Runner", role: "", color: "#6B7280" }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error("The Showcase Runner could not be set up.");
  const actor: InstallationActor = { personId: SHOWCASE_RUNNER_PERSON };
  issued.add(actor);
  return actor;
}
