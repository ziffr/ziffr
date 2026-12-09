// What came of the Tips (GLOSSARY: Tip, Installation Admin; spec 0091, "No tracking"): for each Tip, how many people were
// sent it and how many of them have done what it describes, as counts for the Installation Admin. Nothing is tracked: no
// open pixel, no click redirect, no link parameter. "Done it" is read from the person's own records by the same rule that
// stops a Tip being sent to someone who has done it (tipsDoneBy), so it is true for anyone who has done it now,
// also those who did it later for other reasons and not because of the mail. Counts only, never a name or an id.
// Bounded: the people checked are the SAMPLE most recent distinct recipients over all Tips together (never more with
// more Tips), checked a few at a time, and at most MAX_ROWS rows are read; `sampled` says when the shares rest on a sample.
import { db } from "./db";
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { tipKnowable, tipsDoneBy } from "./tips";
import { TIPS, type TipId } from "./tips-list";

/** The most people checked in all, across every Tip. */
export const TIPS_RESULTS_SAMPLE = 400;
const CONCURRENCY = 8;
const MAX_ROWS = 5000;
const PAGE = 1000;

/** One Tip's numbers: `sent` to people in all, of whom `checked` were looked at (the latest ones) and `didIt` have done it; `share` is didIt of checked, 0 to 1. */
export type TipResult = { id: TipId; heading: string; sent: number; checked: number; didIt: number; share: number | null; knowable: boolean };
/** The Installation's totals: people with Tips on, people sent at least one, people who stopped them. */
export type TipsResults = { tips: TipResult[]; on: number; reached: number; stopped: number; reachedCapped: boolean; sample: number; sampled: boolean };

const fail = (what: string) => new Error(`The Tips figures could not be read (${what}).`);

/** The counts per Tip and in all. Installation Admins only (the core checks the Actor); it acts for no person. */
export async function tipsResults(actor: InstallationActor): Promise<TipsResults> {
  await assertInstallationAdmin(actor);
  const count = async (wants: boolean) => {
    const r = await db().from("tip_choices").select("person_id", { count: "exact", head: true }).eq("wants", wants);
    if (r.error) throw fail("choices");
    return r.count ?? 0;
  };
  const [on, stopped] = await Promise.all([count(true), count(false)]);

  // Newest first: the sample is the most recent distinct recipients, the same people for every Tip.
  const everyone = new Set<string>();
  const sample: string[] = [];
  let rows = 0;
  for (let from = 0; rows < MAX_ROWS; from += PAGE) {
    const r = await db().from("tips_sent").select("person_id").order("sent_at", { ascending: false }).order("person_id").order("tip").range(from, from + PAGE - 1);
    if (r.error) throw fail("sent");
    for (const x of r.data ?? []) {
      const id = x.person_id as string;
      if (!everyone.has(id) && sample.length < TIPS_RESULTS_SAMPLE) sample.push(id);
      everyone.add(id);
    }
    rows += r.data?.length ?? 0;
    if ((r.data?.length ?? 0) < PAGE) break;
  }
  const reachedCapped = rows >= MAX_ROWS;

  const ids = TIPS.map((t) => t.id).filter(tipKnowable);
  const sentTo = new Map<TipId, Set<string>>();
  for (let i = 0; i < sample.length; i += 200) {
    const r = await db().from("tips_sent").select("person_id, tip").in("person_id", sample.slice(i, i + 200));
    if (r.error) throw fail("sent to the sample");
    for (const x of r.data ?? []) {
      const set = sentTo.get(x.tip as TipId) ?? new Set<string>();
      set.add(x.person_id as string);
      sentTo.set(x.tip as TipId, set);
    }
  }
  // Each person once for all Tips (tipsDoneBy reads their Workspaces once), a few at a time.
  const done = new Map<string, Set<TipId>>();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, sample.length) }, async () => {
    while (next < sample.length) {
      const id = sample[next++];
      done.set(id, await tipsDoneBy(id, ids));
    }
  }));

  const tips: TipResult[] = await Promise.all(TIPS.map(async (tip) => {
    const total = await db().from("tips_sent").select("person_id", { count: "exact", head: true }).eq("tip", tip.id);
    if (total.error) throw fail(tip.id);
    const knowable = tipKnowable(tip.id);
    const people = [...(sentTo.get(tip.id) ?? [])];
    const didIt = knowable ? people.filter((id) => done.get(id)?.has(tip.id)).length : 0;
    return { id: tip.id, heading: tip.heading, sent: total.count ?? 0, checked: people.length, didIt, share: knowable && people.length ? didIt / people.length : null, knowable };
  }));
  return { tips, on, reached: everyone.size, stopped, reachedCapped, sample: sample.length, sampled: everyone.size > sample.length || reachedCapped };
}
