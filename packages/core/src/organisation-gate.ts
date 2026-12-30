// The Organisation Admin screens' one gate (GLOSSARY: Organisation, Organisation Admin; spec 0114). Every operation of those
// screens asks it first, so there is exactly one place that says whether they exist for an Organisation. They exist only on a hosted
// Installation, for an Organisation that Ziffr Cloud pushed the `organisation_admin` feature for, and only while the Installation
// Setting ZIFFR_ORGANISATION_ADMIN is on. A License on a self-hosted Installation cannot grant it: the hosted check comes first, and
// an Organisation Cloud never pushed for (the implicit one, the demo's) answers "no" here, stricter than the "everything on" a
// self-hosted Installation otherwise gets for its features.
import { Forbidden } from "./actor";
import { organisationFeatureAccess } from "./feature-access";
import { installationIsHosted } from "./organisations";
import { settingsInEffectFresh } from "./settings-in-effect";

/** Whether this Installation has the Organisation screens at all: hosted and switched on. A Workspace Transfer is offered under this
 * alone, because the person who tried Ziffr on their own has an Organisation that never got the feature; accepting needs the full gate. */
export async function organisationScreensSwitchedOn(): Promise<boolean> {
  if (!(await installationIsHosted())) return false;
  const settings = await settingsInEffectFresh();
  return String(settings.ZIFFR_ORGANISATION_ADMIN ?? "").trim().toLowerCase() === "true";
}

/** Whether the Organisation Admin screens exist for the Organisation: hosted, switched on, and the Organisation holds the feature. */
export async function organisationAdminScreensOn(organisationId: string): Promise<boolean> {
  if (!(await organisationScreensSwitchedOn())) return false;
  const access = await organisationFeatureAccess(organisationId, "organisation_admin");
  return access?.value === true;
}

/** Refuses (Forbidden, in plain words) unless the screens exist for the Organisation; never says which of the three reasons it was. */
export async function assertOrganisationAdminScreens(organisationId: string): Promise<void> {
  if (!(await organisationAdminScreensOn(organisationId))) throw new Forbidden("The Organisation screens are not available for this Organisation.");
}

