// A Scheduled Export's Export Runs, newest first (GLOSSARY: Export Run; spec 0132): facts about each run, never a value.
import type { ExportRun } from "@ziffr/core/export-runs";
import { SettingsSection } from "@/components/page-templates";
import { at, size } from "./words";
import { count } from "../../rows";

const RESULT = { running: "Running", ready: "Ready", failed: "Failed" } as const;
const GONE: Record<string, string> = { expired: "their time was up", not_visible: "they held something that may no longer be given out", workspace_closed: "the Workspace was closed" };

const deleted = (reason: string | null) => `Files deleted: ${GONE[reason ?? ""] ?? "they are no longer kept"}.`;

/** Whether a ready run's files are still there: past their time they are not, even before they are deleted. */
function files(r: ExportRun, timeZone: string) {
  if (r.filesDeletedAt) return deleted(r.filesDeletedReason);
  return new Date(r.expiresAt) <= new Date() ? deleted("expired") : `Files kept until ${at(r.expiresAt, timeZone)}.`;
}

function push(p: NonNullable<ExportRun["push"]>, timeZone: string) {
  if (p.state === "pushed") return `Sent to storage${p.pushedAt ? ` on ${at(p.pushedAt, timeZone)}` : ""}.`;
  const tries = p.attempts ? ` after ${count(p.attempts, "try", "tries")}` : "";
  const why = p.problem ? ` ${p.problem}` : "";
  if (p.state === "waiting") return `Waiting to be sent to storage${tries}.${why}`;
  if (p.state === "cancelled") return `Not sent to storage.${why}`;
  return `Could not be sent to storage${tries}.${why}`;
}

/** The run history. */
export function Runs({ runs, timeZone }: { runs: ExportRun[]; timeZone: string }) {
  return (
    <SettingsSection title="Runs" description={`Times are in ${timeZone.replace(/_/g, " ")}.`}>
      {!runs.length && <p className="text-sm text-muted-foreground">No runs yet.</p>}
      <ul className="divide-y divide-border text-sm">
        {runs.map((r) => (
          <li key={r.id} className="space-y-1 py-3 break-words first:pt-0">
            <p><span className="font-medium">Run {r.number}: {RESULT[r.status]}</span> <span className="text-muted-foreground">{at(r.createdAt, timeZone)}, {r.trigger === "now" ? "Run now" : "on schedule"}</span></p>
            {r.reason && <p className="text-destructive">{r.reason}</p>}
            {r.status === "ready" && <p className="text-muted-foreground">{size(r.size ?? 0)}, {count(r.rows ?? 0, "row")}, {count(r.metrics ?? 0, "Metric")}{r.leftOut ? `, ${r.leftOut} left out (see manifest.json)` : ""}.</p>}
            {r.status === "ready" && <p className="text-muted-foreground">{files(r, timeZone)} {r.fetchedAt ? `Fetched ${at(r.fetchedAt, timeZone)}.` : "Not fetched in full by a program."}</p>}
            {r.push && <p className="text-muted-foreground">{push(r.push, timeZone)}</p>}
          </li>
        ))}
      </ul>
    </SettingsSection>
  );
}
