// Connections → Going out → Scheduled Exports (GLOSSARY: Scheduled Export; spec 0132, ticket #3520): the list, with a warning
// for runs a program never fetched.
import Link from "next/link";
import { listExportRuns, listUnfetchedExports } from "@ziffr/core/export-runs";
import { scheduleSentence } from "@ziffr/core/feed-schedule-rules";
import { listScheduledExports, SCHEDULED_EXPORTS_PER_WORKSPACE } from "@ziffr/core/scheduled-exports";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { count, HowTo, Row, Rows, SubPage } from "../../rows";
import { exportsGate } from "./gate";
import { at, unfetched } from "./words";

export default async function ScheduledExportsPage() {
  const gate = await exportsGate();
  if (gate.refused) return gate.refused;
  const { actor, rules } = gate;
  const [list, runs, missed] = await Promise.all([listScheduledExports(actor), listExportRuns(actor), listUnfetchedExports(actor)]);
  return (
    <SubPage tab="going-out">
      <p className="max-w-3xl text-sm text-muted-foreground">Ziffr writes your numbers to CSV or JSON files on a schedule, for a BI tool or warehouse. A program fetches them with an Access Key, or Ziffr sends them to your storage. They hold only what every Member sees.</p>
      {rules.why && <p className="text-sm text-muted-foreground">{rules.why}</p>}
      {missed.map((m) => {
        const e = list.find((x) => x.id === m.exportId);
        return e ? <Alert key={m.exportId}><AlertDescription className="break-words">{e.name}: {unfetched(m.number, m.expiredAt, e.timeZone)}</AlertDescription></Alert> : null;
      })}
      {list.length > 0 && (
        <Rows>
          {list.map((e) => {
            const last = runs.find((r) => r.exportId === e.id);
            const state = !last ? "not run yet" : last.status === "failed" ? "last run failed" : last.status === "running" ? "running now" : `last run ${at(last.createdAt, e.timeZone)}`;
            return <Row key={e.id} href={`/connectors/going-out/exports/${e.id}`} title={e.name} status={`${scheduleSentence(e.schedule)}, ${e.format.toUpperCase()}, ${state}`} />;
          })}
        </Rows>
      )}
      {!rules.why && (list.length < SCHEDULED_EXPORTS_PER_WORKSPACE
        ? <Link href="/connectors/going-out/exports/new" className={buttonVariants({ className: "min-h-11 self-start" })}>New Scheduled Export</Link>
        : <p className="text-sm text-muted-foreground">You have {count(list.length, "Scheduled Export")}, the most a Workspace holds. Delete one to add another.</p>)}
      <HowTo path="user-guide/workspace-settings/#scheduled-exports">How to set up a Scheduled Export</HowTo>
    </SubPage>
  );
}
