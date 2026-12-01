// The Access Log of one Access Key or Feed Key (GLOSSARY: Access Log): its recent calls, folded away under a summary.
import type { AccessLogEntry } from "@ziffr/core/access-log";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** A call's time as the key lists show it, such as "19 Nov 2026, 14:05". */
export const callTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** A short log, so closer set than a table of records. Its words wrap, so a long route stays on a phone's screen. */
const head = "h-auto px-0 py-1 pr-3 font-normal";
const cell = "px-0 py-1 pr-3 align-top whitespace-normal";

/** A key's recent calls, newest first, when and what each was and how it ended; "No calls yet" without any. */
export function RecentCalls({ calls }: { calls: AccessLogEntry[] | undefined }) {
  return (
    <details className="w-full text-xs">
      <summary className="cursor-pointer max-md:content-center text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">{calls?.length ? `Recent calls (last ${callTime(calls[0].at)})` : "No calls yet"}</summary>
      {!!calls?.length && (
        <Table className="mt-2 max-w-xl text-xs">
          <TableHeader><TableRow className="hover:bg-transparent"><TableHead className={head}>When</TableHead><TableHead className={head}>Call</TableHead><TableHead className={head}>Result</TableHead></TableRow></TableHeader>
          <TableBody>
            {calls.map((c, i) => (
              <TableRow key={i}><TableCell className={cell}>{callTime(c.at)}</TableCell><TableCell className={cn(cell, "break-all font-mono")}>{c.method} {c.route}</TableCell><TableCell className={cn(cell, c.status >= 400 && "text-destructive")}>{c.status}</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </details>
  );
}
