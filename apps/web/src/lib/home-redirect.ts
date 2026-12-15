// Where Home sends a person before showing a dashboard, and where the old Setup Guide address sends an Owner or Admin
// (spec 0052, spec 0067; GLOSSARY: First Steps, Setup Guide). Pure, so each is one table test. The targets are fixed
// relative paths and never come from the request. Home leads once: the core notes it, so there is no loop.
import { FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";

/** The fixed paths Home may send someone to. */
export type HomeRedirect = typeof FIRST_STEPS_PATH | "/dashboards" | null;

/** What is waiting for the person (an Owner's First Steps; a Guest has no Home in their menu, so Dashboards), or null to show Home. A Member's Setup Guide no longer opens by
 * itself (spec 0080 ticket 14): Home's next-step card leads to it. */
export function homeRedirect(pending: { firstSteps: boolean; guest?: boolean }): HomeRedirect {
  if (pending.guest) return "/dashboards";
  return pending.firstSteps ? FIRST_STEPS_PATH : null;
}

/** Where `/setup` sends an Owner or Admin, who have no Setup Guide: the step they asked for lives on its own page now. */
export function managersSetupTarget(step: string | undefined): "/connectors" | "/team" | "/" {
  return step === "ways" ? "/connectors" : step === "team" ? "/team" : "/";
}
