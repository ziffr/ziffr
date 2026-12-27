// The priced Starter Kits of this Workspace (GLOSSARY: Kit Price, Kit Trial, Locked Kit, Partner Link): days left or
// locked, the price in the seller's words and, for Owners and Admins, where the Unlock Code is entered.
import { Refused } from "@ziffr/core/actor";
import type { Actor } from "@ziffr/core/actor";
import { kitStandings, type KitStanding } from "@ziffr/core/kit-lock";
import { kitUnlock } from "@ziffr/ee-kit-unlock";
import { PageCard } from "@/components/page-templates";
import { UnlockForm } from "./unlock-form";

/** The state of a kit in a few plain words. */
function stateWords({ state, daysLeft }: KitStanding): string {
  if (state === "locked") return "Locked. Your numbers are kept and can be exported.";
  const left = daysLeft === null ? "" : daysLeft === 1 ? "last day today" : `${daysLeft} days left`;
  if (state === "trial") return `Trial: ${left}.`;
  return left ? `Unlocked: ${left}.` : "Unlocked.";
}

// The number belongs to a kit installed here; a kit removed since keeps its terms but has none to show.
const numberOf = (actor: Actor, packId: string) =>
  kitUnlock(actor, packId).then((u) => u.number).catch((e) => { if (e instanceof Refused) return null; throw e; });

/** One card for each priced kit; nothing without one. `manages` shows the Unlock Number, which the core checks again. */
export async function KitTerms({ actor, manages }: { actor: Actor; manages: boolean }) {
  const standings = await kitStandings(actor);
  if (!standings.length) return null;
  const numbers = await Promise.all(standings.map((k) => (manages ? numberOf(actor, k.packId) : null)));
  return (
    <>
      {standings.map((k, i) => (
        <PageCard key={k.packId} title={k.name}>
          <div className="space-y-3">
            <p className="text-sm font-medium">{stateWords(k)}</p>
            <p className="text-sm break-words">{k.price}{k.priceDescription ? <span className="block text-muted-foreground">{k.priceDescription}</span> : null}</p>
            {k.links.length > 0 && (
              <ul className="space-y-1">
                {k.links.map((l) => (
                  <li key={l.url} className="text-sm break-words">
                    <a className="inline-flex min-h-11 items-center underline" href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a>
                    {l.description ? <span className="block text-muted-foreground">{l.description}</span> : null}
                  </li>
                ))}
              </ul>
            )}
            {numbers[i] ? <UnlockForm kitId={k.packId} number={numbers[i]} />
              : k.state === "locked" && !manages ? <p className="text-sm text-muted-foreground">An Owner or Admin can enter an unlock code here.</p> : null}
          </div>
        </PageCard>
      ))}
    </>
  );
}
