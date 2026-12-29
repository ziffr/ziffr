// Your Access Keys (specs 0006, 0095; GLOSSARY: Access Key, Access Log). Security: only the person's own keys and their
// log are handed to the browser, whatever the role. Every key of the Workspace, for Owners and Admins, is on
// Connections → Going out; Calendar Links and Spreadsheet Links are under "Links that show data" there.
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getProfiles } from "@/lib/data";
import { keysAllowed, listAccessKeys } from "@ziffr/core/access-keys";
import { accessLog } from "@ziffr/core/access-log";
import { listScheduledExports } from "@ziffr/core/scheduled-exports";
import { FormPage } from "@/components/page-templates";
import { AccessKeys } from "./keys";

export default async function KeysPage() {
  const actor = await currentActor();
  // A Guest sees only what is shared with them: the menus offer them no Workspace pages, so the page refuses them too,
  // unless they hold Access Keys from before they became a Guest: then they may still see them and read their log.
  if (actor.role === "guest" && (await listAccessKeys(actor)).length === 0) redirect("/metrics");
  // The demo has no Access Keys: a key there would act as a made-up person for anyone.
  if (await isDemo()) {
    return (
      <FormPage title="Access Keys">
        <p className="text-sm text-muted-foreground">The demo has no Access Keys: a key there would act as a made-up person for anyone.</p>
      </FormPage>
    );
  }
  const admin = actor.role === "owner" || actor.role === "admin";
  // The core refuses a key for a Nordwind or Showcase Workspace: no form is offered there.
  const allowed = await keysAllowed(actor.workspaceId);
  // Only your own keys here; every key of the Workspace is on Connections → Going out.
  const [all, people, exports] = await Promise.all([listAccessKeys(actor), getProfiles(), admin ? listScheduledExports(actor) : []]);
  const keys = all.filter((k) => k.created_by === actor.personId);
  const logs = Object.fromEntries(await Promise.all(keys.map(async (k) => [k.id, await accessLog(actor, k.id, 20)] as const)));
  return (
    <FormPage title="Access Keys">
      <AccessKeys keys={keys} logs={logs} people={Object.fromEntries(people.map((p) => [p.id, p.name]))} viewer={actor.personId} isOwner={actor.role === "owner"} canCreate={allowed && actor.role !== "guest"} description={allowed ? undefined : "A Nordwind Workspace has no Access Keys: nothing in it is reached from outside Ziffr."} canReadUsage={admin} role={actor.role} exports={exports.map((x) => ({ id: x.id, name: x.name }))} />
      {admin && <p className="text-sm text-muted-foreground">Looking for other people&rsquo;s keys? <Link href="/connectors/going-out/keys" className="font-medium text-foreground underline underline-offset-4">All keys of the Workspace</Link></p>}
    </FormPage>
  );
}
