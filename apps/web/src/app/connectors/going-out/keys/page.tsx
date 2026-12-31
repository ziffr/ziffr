// Connections → Going out → Access Keys (specs 0020, 0095; GLOSSARY: Access Key, Access Log): every key of the Workspace.
// The keys of Spreadsheet Sources (spec 0147) are listed below, with their person and dates only.
// Security: Owners and Admins only, as before; everyone else is sent back. Keys are made on the person's own page.
import { redirect } from "next/navigation";
import { getProfiles } from "@/lib/data";
import { isDemo } from "@/lib/auth";
import { listAccessKeys } from "@ziffr/core/access-keys";
import { accessLog } from "@ziffr/core/access-log";
import { listScheduledExports } from "@ziffr/core/scheduled-exports";
import { AccessKeys } from "@/app/settings/keys/keys";
import { listSpreadsheetKeys } from "@ziffr/core/spreadsheet-sources";
import { SubPage } from "../../rows";
import { SpreadsheetKeys } from "@/app/settings/keys/spreadsheet-keys";
import { goingOut } from "../data";

export default async function AllKeysPage() {
  const { actor, admin } = await goingOut();
  if (!admin) redirect("/connectors/going-out");
  const [keys, people, exports, fileKeys] = await Promise.all([listAccessKeys(actor), getProfiles(), isDemo().then((demo) => (demo ? [] : listScheduledExports(actor))), listSpreadsheetKeys(actor)]);
  const logs = Object.fromEntries(await Promise.all(keys.map(async (k) => [k.id, await accessLog(actor, k.id, 20)] as const)));
  return (
    <SubPage tab="going-out" also={{ href: "/settings/keys", label: "Your Access Keys" }}>
      <AccessKeys keys={keys} logs={logs} people={Object.fromEntries(people.map((p) => [p.id, p.name]))} viewer={actor.personId} isOwner={actor.role === "owner"} canCreate={false} canReadUsage={false} role={actor.role} exports={exports.map((x) => ({ id: x.id, name: x.name }))} title="Access Keys" description="Every key people made here, and what it called. Each person makes their own under Your settings." />
      {fileKeys.length > 0 && <SpreadsheetKeys keys={fileKeys} people={Object.fromEntries(people.map((p) => [p.id, p.name]))} />}
    </SubPage>
  );
}
