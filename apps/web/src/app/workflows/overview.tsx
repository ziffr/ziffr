// The overview of all Workflows (GLOSSARY: Workflow): a table on a larger screen, stacked rows on a phone. Each row is
// one link to the Workflow. The counts come from the core's overviewRow, over what this viewer may see.
import Link from "next/link";
import type { OverviewRow } from "@ziffr/core/workflow-overview";
import { cn } from "@/lib/utils";

const COLUMNS = "md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_8rem]";

/** One Workflow as listed: its id, name, owner's first name and figures. */
export type Listed = { id: number; name: string; owner: string; row: OverviewRow };

/** The list of Workflows. */
export function Overview({ workflows }: { workflows: Listed[] }) {
  return (
    <div role="table" aria-label="Workflows" className="stock overflow-hidden rounded-[var(--radius-card)] text-sm">
      <div role="row" className={cn("hidden gap-4 border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground md:grid", COLUMNS)}>
        <span role="columnheader">Workflow</span><span role="columnheader">Values in</span><span role="columnheader">Next</span><span role="columnheader">State</span>
      </div>
      {workflows.map(({ id, name, owner, row }) => (
        <Link key={id} role="row" href={`/workflows/${id}`} className={cn("grid min-h-11 gap-x-4 gap-y-2 border-b border-border px-4 py-3 no-underline last:border-b-0 hover:bg-muted md:items-center", COLUMNS)}>
          <span role="cell" className="min-w-0 [overflow-wrap:anywhere]">
            <span className="block font-medium">{name}</span>
            <span className="block text-xs text-muted-foreground">by {owner}, {row.metrics} {row.metrics === 1 ? "Metric" : "Metrics"}{row.rhythm && `, ${row.rhythm}`}</span>
          </span>
          <span role="cell">
            <span className="block text-xs"><span className="md:hidden">Values in: </span>{row.of ? `${row.in} of ${row.of}` : "No values asked for"}{row.period && <span className="text-muted-foreground">, {row.period}</span>}</span>
            <span aria-hidden className="mt-1 block h-1.5 max-w-40 overflow-hidden rounded-full bg-muted-foreground/20"><span className="block h-full bg-[var(--foreground)]" style={{ width: `${row.of ? Math.round((row.in / row.of) * 100) : 0}%` }} /></span>
          </span>
          <span role="cell" className={cn(row.next.late && "text-destructive")}><span className="md:hidden">Next: </span>{row.next.text}</span>
          <span role="cell">
            <span className={cn("inline-block rounded-[var(--radius-control)] border px-1.5 py-0.5 text-xs", row.state.kind === "late" ? "border-destructive text-destructive" : row.state.kind === "complete" ? "border-[var(--foreground)]" : "border-border")}>{row.state.label}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}
