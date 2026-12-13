// A hosted Organisation with the Organisation Admin screens on, for the database tests of spec 0114: the Installation Setting, the
// feature pushed the way Ziffr Cloud does it, an Organisation Admin, and one Workspace with an Owner. `cleanup` undoes all of it.
import { db } from "../db";
import { setCloudFeatureOrganisation } from "../feature-access";
import { hostedInstallation, organisationIdOf, workspace } from "./db-fixtures";

const KEY = "k".repeat(40);

/** Switches the screens on for the Organisation of a Workspace (setting and feature), or leaves one of the two off. */
export async function screensOn(organisation: string, which: { setting?: boolean; feature?: boolean } = {}) {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  if (which.setting !== false) await db().from("installation_settings").upsert({ name: "ZIFFR_ORGANISATION_ADMIN", value: "true" }).throwOnError();
  if (which.feature !== false) await setCloudFeatureOrganisation({ cloud: true } as never, organisation, { size: null, overrides: [{ key: "organisation_admin", value: true, reason: "Test", endsAt: null }] });
}

/** A hosted Organisation of one Workspace with an Owner who is also its Organisation Admin. */
/** `hosted: false` leaves the hosted switch to a first setup of the same test (it cannot be switched off while Organisations exist). */
export async function adminSetup(on: { setting?: boolean; feature?: boolean; hosted?: boolean } = {}) {
  const undo: (() => Promise<void>)[] = on.hosted === false ? [] : [await hostedInstallation()];
  const w = await workspace("People");
  const owner = await w.person("owner");
  const organisation = await organisationIdOf(w.id);
  await db().from("organisation_admins").upsert({ organisation_id: organisation, person_id: owner }).throwOnError();
  await screensOn(organisation, on);
  const cleanup = async () => {
    delete process.env.ZIFFR_CLOUD_KEY;
    await db().from("organisation_blocks").delete().eq("organisation_id", organisation);
    await db().from("organisation_requests").delete().eq("organisation_id", organisation);
    await db().from("organisation_log").delete().eq("organisation_id", organisation);
    await db().from("installation_settings").delete().eq("name", "ZIFFR_ORGANISATION_ADMIN");
    await db().from("feature_access_organisations").delete().eq("organisation_id", organisation);
    await db().from("feature_access_organisation_overrides").delete().eq("organisation_id", organisation);
    await db().from("invitations").delete().eq("workspace_id", w.id);
    await db().from("organisation_admins").delete().eq("organisation_id", organisation);
    await w.cleanup();
    for (const u of undo.reverse()) await u();
  };
  return { w, owner, organisation, cleanup };
}

/** Blocks a person in the Organisation of a Workspace by the row alone, for tests of what a block stops; returns the undo. */
export async function blockInOrganisationOf(workspaceId: string, personId: string) {
  const organisation = await organisationIdOf(workspaceId);
  await db().from("organisation_blocks").insert({ organisation_id: organisation, person_id: personId, blocked_by: personId }).throwOnError();
  return async () => { await db().from("organisation_blocks").delete().eq("organisation_id", organisation).eq("person_id", personId); };
}
