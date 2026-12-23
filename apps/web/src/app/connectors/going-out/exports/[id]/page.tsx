// Connections → Going out → Scheduled Exports → one (GLOSSARY: Scheduled Export, Export Run; spec 0132, ticket #3520): run now,
// what it writes, how a program fetches it, where Ziffr sends it, and its runs. Security: everything is read through the core for
// an Owner or Admin; the storage's login is never among it.
import { TrailName } from "@/components/page-trail";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { exportChoices } from "@ziffr/core/export-choices";
import { getExportDestination } from "@ziffr/core/export-destinations";
import { listExportRuns, listUnfetchedExports } from "@ziffr/core/export-runs";
import { getScheduledExport } from "@ziffr/core/scheduled-exports";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SettingsSection } from "@/components/page-templates";
import { SubPage } from "../../../rows";
import { Destination } from "../destination";
import { ExportForm } from "../export-form";
import { exportsGate } from "../gate";
import { DeleteExport, RunNow } from "../run-actions";
import { Runs } from "../runs";
import { webhookChoices } from "../webhook-choices";
import { unfetched } from "../words";

export default async function ScheduledExportPage({ params }: { params: Promise<{ id: string }> }) {
  const gate = await exportsGate();
  if (gate.refused) return gate.refused;
  const { actor, rules } = gate;
  const { id } = await params;
  const found = await getScheduledExport(actor, id).catch((e) => { if (e instanceof Forbidden) notFound(); throw e; });
  const [choices, webhooks, destination, runs, missed] = await Promise.all([exportChoices(actor), webhookChoices(actor), getExportDestination(actor, found.id), listExportRuns(actor, found.id), listUnfetchedExports(actor)]);
  const late = missed.find((m) => m.exportId === found.id);
  return (
    <SubPage tab="exports">
      <TrailName name={found.name} />
      <h2 className="text-lg font-medium break-words">{found.name}</h2>
      {rules.why && <p className="text-sm text-muted-foreground">{rules.why}</p>}
      {late && <Alert><AlertDescription>{unfetched(late.number, late.expiredAt, found.timeZone)}</AlertDescription></Alert>}
      {!rules.why && <RunNow id={found.id} />}
      <Runs runs={runs} timeZone={found.timeZone} />
      {!rules.why && <ExportForm key={found.updatedAt} choices={choices} webhooks={webhooks} saved={found} />}
      <SettingsSection title="Fetching with a program" description="A program asks for the newest run and downloads its files. It needs an Access Key that may only fetch this Scheduled Export.">
        <p className="text-sm">Create a key in Access Keys: choose “Fetch a Scheduled Export” and pick “{found.name}”.</p>
        <Link href="/settings/keys" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Open Access Keys</Link>
        <p className="text-sm text-muted-foreground">The id of this Scheduled Export is <code className="font-mono text-xs break-all">{found.id}</code>.</p>
      </SettingsSection>
      <Destination key={destination?.updatedAt ?? "none"} id={found.id} saved={destination} push={rules.push && !rules.why} />
      <DeleteExport id={found.id} name={found.name} />
    </SubPage>
  );
}
