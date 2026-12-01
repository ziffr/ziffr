// Where a Pack's numbers come from, and what it brings and still needs (spec 0058, GLOSSARY: Comes From, Pack), before
// installing, in Help and at Set up: a table of the numbers, those with the same answer on one row, and two short lists,
// all in Ziffr's words from the Pack's overview.
// Security: names, kinds of system and notes are a stranger's text. Each is a React text node; nothing of it is read as
// markup and nothing becomes a link.
import { comesFromGroups, includedAndNeeded, type KeptOverview } from "@ziffr/pack/comes-from";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** The table "Where the numbers come from": one row for the numbers that share an answer; on a phone the two columns
 * sit under each other. */
function NumbersTable({ overview }: { overview: KeptOverview }) {
  if (!overview.numbers.length) return null;
  return (
    <Table className="caption-top">
      <TableCaption className="mt-0 pb-1.5 text-left font-medium text-foreground">Where the numbers come from</TableCaption>
      <TableHeader className="sr-only"><TableRow><TableHead scope="col">Numbers</TableHead><TableHead scope="col">Where they come from</TableHead></TableRow></TableHeader>
      <TableBody>
        {comesFromGroups(overview.numbers).map((g) => (
          <TableRow key={g.keys[0]} className="flex flex-col border-t py-1.5 @md:table-row @md:py-0">
            <TableHead scope="row" className="h-auto p-0 whitespace-normal text-foreground @md:w-2/5 @md:py-1.5 @md:pr-3 @md:align-top">{g.names.join(", ")}</TableHead>
            <TableCell className="p-0 whitespace-normal @md:py-1.5 @md:align-top">
              {g.from}
              {g.delivered && <span className="block text-xs text-muted-foreground">{g.delivered}</span>}
              {g.note && <span className="block text-xs text-muted-foreground">{g.note}</span>}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** One of the two lists, with its title. */
function Lines({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div>
      <h4 className="font-medium">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
    </div>
  );
}

/** "Included" and "What you still need": what installing brings, and what the installer provides on top. */
function PackNeeds({ overview, included }: { overview: KeptOverview; included: boolean }) {
  const lists = includedAndNeeded(overview, overview.targets);
  return (
    <div className="grid gap-3 @xl:grid-cols-2">
      {included && <Lines title="Included" lines={lists.included} />}
      <Lines title="What you still need" lines={lists.needed.length ? lists.needed : ["Nothing more than installing and setting up."]} />
    </div>
  );
}

/** Where a Pack's numbers come from, then what is still needed and, unless `included` is off (at Set up), what is
 * included. It lays itself out by the room it is given, a page or the side panel. */
export function PackNumbersView({ overview, included = true }: { overview: KeptOverview; included?: boolean }) {
  return (
    <section aria-label="Where the numbers come from, and what you need" className="@container space-y-3 rounded-[var(--radius-control)] border border-input p-3 text-sm [overflow-wrap:anywhere]">
      <NumbersTable overview={overview} />
      <PackNeeds overview={overview} included={included} />
    </section>
  );
}
