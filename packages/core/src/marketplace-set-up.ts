// Whether set-up is finished for the Marketplace connection (spec 0070; GLOSSARY: Marketplace, Installation Admin):
// the one gate before which nothing at all is sent there. It answers a yes or no and reads nothing about a person.
import { db } from "./db";
import { serverAdminAddresses } from "./installation-admins";
import { settingSources } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";

/** True once the set-up step is finished, or an Installation Admin saved the switch on the page, or the step is never
 * shown (the server names the admins) and there is a Workspace besides the demo. A read that fails answers false. */
export async function marketplaceSetUpFinished(): Promise<boolean> {
  try {
    const { data, error } = await db().from("marketplace_connection").select("setup_finished_at").eq("singleton", true).single();
    if (error || !data) return false;
    if (data.setup_finished_at || (await settingSources()).ZIFFR_MARKETPLACE === "page") return true;
    if (!serverAdminAddresses().length) return false;
    const found = await db().from("workspaces").select("id").neq("id", DEMO_WORKSPACE_ID).limit(1);
    return !found.error && Boolean(found.data?.length);
  } catch {
    return false;
  }
}
