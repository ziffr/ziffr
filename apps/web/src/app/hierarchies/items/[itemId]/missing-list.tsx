// The missing cells behind "231 of 250 in" (spec 0131; GLOSSARY: Hierarchy Item, Due Date): where, who, when it was due,
// and Remind. It draws only what `getMissing` returned, which is nothing where the count itself is not shown.
import { format, parseISO } from "date-fns";
import type { Actor } from "@ziffr/core/actor";
import { getMissing, type MissingCell } from "@ziffr/ee-hierarchies";
import { Card, CardContent } from "@/components/ui/card";
import { RemindButton } from "./remind-button";

const HELD = { waiting: "Waiting for approval", rejected: "Rejected" } as const;

/** Who a cell waits for, in words. */
const whoWords = (c: MissingCell) => (c.sentBy === "nobody" ? "Nobody is asked for it" : c.sentBy === "feed" ? "A Feed sends it" : c.who.join(", "));

/** The list, below the item's own figures. */
export async function MissingList({ actor, itemId, numberId, period }: { actor: Actor; itemId: string; numberId: string; period: string }) {
  const missing = await getMissing(actor, { itemId, numberId, period });
  if (!missing) return null;
  return (
    <section id="missing" aria-labelledby="missing-heading" className="scroll-mt-20 space-y-2">
      <h2 id="missing-heading" className="text-base font-semibold">Missing: {missing.cells.length} of {missing.countOf}</h2>
      {!missing.cells.length ? <p className="text-sm text-muted-foreground">All are in.</p> : (
        <Card>
          <CardContent>
            <ul>
              {missing.cells.map((c) => {
                const where = c.path.join(" › ");
                return (
                  <li key={c.itemId} className="flex flex-col gap-2 border-t py-3 first:border-t-0 sm:flex-row sm:items-center sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium break-words">{where}</p>
                      <p className="text-sm break-words text-muted-foreground">
                        {whoWords(c)}{c.due && `, due ${format(parseISO(c.due), "d MMM yyyy")}`}
                      </p>
                      {c.held && <p className="text-sm font-medium">{HELD[c.held]}</p>}
                    </div>
                    {c.canRemind && <RemindButton itemId={c.itemId} numberId={numberId} period={period} label={where} />}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
