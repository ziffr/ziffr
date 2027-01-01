// The Heads-ups of the person, for the line about what Ziffr found on the Analyze page (GLOSSARY: Heads-up, Takeaway; spec 0041, ticket 14): what Ziffr noticed in
// Metrics the person may see, in the Takeaway's own words, strongest first, with Not useful and Mute. The list is not drawn on the page:
// it goes to the side panel behind the block, which says how many there are. With none there is no block.
// Security: everything here comes from the core's `myHeadsUps` for the signed-in person, so only Heads-ups about Metrics they may
// see (both of a pair) reach the page; a failure says nothing about why.
import { cache } from "react";
import type { Actor } from "@ziffr/core/actor";
import { myHeadsUps, type MyHeadsUps } from "@ziffr/core/heads-up-state";
import { HeadsUpLook } from "@/components/heads-up-look";
import { TakeawayBrief } from "@/components/takeaway-view";
import { JudgementLine } from "@/components/judgement-line";
import { buttonVariants } from "@/components/ui/button";
import { HeadsUpItem } from "./heads-up-buttons";
import { HeadsUpsHint, type HintState } from "./heads-up-hint";

/** The Heads-ups of the person, or null when they could not be read just now. */
const read = cache(async (actor: Actor): Promise<MyHeadsUps | null> => {
  try {
    return await myHeadsUps(actor, { audience: "member" });
  } catch {
    // Not the words of the error: nothing is told, and nothing says why.
    return null;
  }
});

/** The block shows a state, never the words of an error. */
function stateOf(heads: MyHeadsUps | null): HintState {
  if (heads === null) return { kind: "unread" };
  if (!heads.on) return { kind: "off" };
  return { kind: "count", count: heads.items.length };
}

/** What Ziffr found, with the list of Heads-ups for its side panel: `demo` is read-only (no Not useful, no Mute). `place` splits one
 * read in two: the line about the findings goes to the top, the note that they are off or unread stays quietly below it. */
export async function HeadsUpsSection({ actor, demo, place }: { actor: Actor; demo: boolean; place: "found" | "quiet" }) {
  const heads = await read(actor);
  if ((stateOf(heads).kind === "count") !== (place === "found")) return null;
  const items = heads?.on ? heads.items : [];
  return (
    <HeadsUpsHint state={stateOf(heads)}>
      <ul aria-label="Heads-ups" className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)]">
        {items.map((h) => (
          <HeadsUpItem
            key={h.key} headsUpKey={h.key} named={h.named.map((m) => ({ id: m.id, name: m.name }))} readOnly={demo}
            // A whole page load, so that the canvas starts afresh on this Heads-up.
            look={<HeadsUpLook full href={`/analyze?headsup=${encodeURIComponent(h.key)}`} aria-label={`Look at ${h.named.map((m) => m.name).join(" and ")}`} className={buttonVariants({ size: "sm", className: "max-sm:h-11" })}>Look</HeadsUpLook>}
          >
            <TakeawayBrief takeaway={h.takeaway} />
          </HeadsUpItem>
        ))}
      </ul>
      {items.length > 0 && <JudgementLine className="mt-3" />}
      <p className="mt-3 text-xs text-muted-foreground">Ziffr looks again every few hours and says nothing when there is nothing to say.</p>
    </HeadsUpsHint>
  );
}
