// What came of the Tips (GLOSSARY: Tip, Installation Admin; spec 0091): a small table of counts on the Usage page, one line
// for each Tip. Counts only; the page gets no name, id or record. Drawn on the server.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TipsResults } from "@ziffr/core/tips-results";

const n = (x: number) => x.toLocaleString("en-US");

/** The plain placeholder while the figures are read. */
export function TipsResultsSkeleton() {
  return <section className="space-y-2" aria-busy="true"><h3 className="text-sm font-medium">Tips</h3><div className="h-24 max-w-[62ch] animate-pulse rounded-md bg-muted" /></section>;
}

/** The Tips table, or "No Tips sent yet". */
export function TipsResultsSection({ results }: { results: TipsResults }) {
  const sent = results.tips.filter((t) => t.sent > 0);
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">Tips</h3>
      <p className="max-w-[62ch] text-sm text-muted-foreground">
        {n(results.on)} {results.on === 1 ? "person has" : "people have"} Tips on, {n(results.reached)} {results.reached === 1 ? "has" : "have"} been sent at least one{results.reachedCapped ? " (at least)" : ""} and {n(results.stopped)} stopped them.
        &quot;Did it&quot; counts people who have done what the Tip describes by now, whether or not the Tip was the reason. Ziffr tracks no opens or clicks.
      </p>
      {sent.length ? (
        <div className="relative overflow-x-auto">
          <Table className="w-full min-w-[26rem] text-sm">
            <TableHeader><TableRow className="text-left text-xs text-muted-foreground">
              <TableHead scope="col" className="whitespace-normal py-1 pr-3 font-normal">Tip</TableHead>
              {["Sent to", "Did it", "Share"].map((h) => <TableHead key={h} scope="col" className="whitespace-normal py-1 pr-3 text-right font-normal">{h}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody className="divide-y divide-border">
              {sent.map((t) => (
                <TableRow key={t.id}>
                  <TableHead scope="row" className="whitespace-normal py-1 pr-3 text-left font-normal">{t.heading}</TableHead>
                  <TableCell className="whitespace-normal fig py-1 pr-3 text-right">{n(t.sent)}</TableCell>
                  <TableCell className="whitespace-normal fig py-1 pr-3 text-right">{t.knowable ? n(t.didIt) : "·"}</TableCell>
                  <TableCell className="whitespace-normal fig py-1 pr-3 text-right">{!t.knowable || t.share === null ? "·" : `${Math.round(t.share * 100)}%`}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {results.sampled && <p className="mt-1 max-w-[62ch] text-xs text-muted-foreground">From the {n(results.sample)} most recent people. &quot;·&quot; means Ziffr cannot tell whether that Tip was done.</p>}
        </div>
      ) : <p className="text-sm">No Tips sent yet.</p>}
    </section>
  );
}
