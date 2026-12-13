// Whether Settings lists the Organisation Requests inbox (GLOSSARY: Organisation Request; spec 0114): for Owners and Admins of a
// Workspace outside the demo, where the Organisation screens exist. Only a link: the page and the core check again.
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { organisationAdminScreensOn } from "@ziffr/core/organisation-gate";

/** True when the inbox link belongs in Settings for this person here; any failure of the lookup means "no". */
export async function showsOrganisationRequests(role: string, workspaceId: string, demo: boolean): Promise<boolean> {
  if (demo || (role !== "owner" && role !== "admin")) return false;
  return organisationOfWorkspaceId(workspaceId).then((o) => organisationAdminScreensOn(o.id)).catch(() => false);
}
