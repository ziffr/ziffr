// What came of the Tips (GLOSSARY: Tip, Installation Admin; spec 0091, "No tracking"): for each Tip, how many people were
// sent it and how many of them have done what it describes, as counts for the Installation Admin. Nothing is tracked: no
// open pixel, no click redirect, no link parameter. "Done it" is read from the person's own records by the same rule that
// stops a Tip being sent to someone who has done it (tipsDoneBy), so it is true for anyone who has done it now,
// also those who did it later for other reasons and not because of the mail. Counts only, never a name or an id.
// Bounded: at most SAMPLE people are checked for each Tip (the most recently sent to) and at most MAX_ROWS rows are
// read for the totals, so the page cannot get slow on a large Installation; `checked` says how many the share rests on.
import { db } from "./db";
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { tipsDoneBy } from "./tips";
import { TIPS, type TipId } from "./tips-list";

/** The most people checked for each Tip. */
export const TIPS_RESULTS_SAMPLE = 500;
const MAX_ROWS = 20_000;
const PAGE = 1000;

/** One Tip's numbers: `sent` to people in all, of whom `checked` were looked at (the latest ones) and `didIt` have done it; `share` is didIt of checked, 0 to 1. */
export type TipResult = { id: TipId; heading: string; sent: number; checked: number; didIt: number; share: number | null };
/** The Installation's totals: people with Tips on, people sent at least one, people who stopped them. */
export type TipsResults = { tips: TipResult[]; on: number; reached: number; stopped: number; reachedCapped: boolean };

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

  const everyone = new Set<string>();
  let rows = 0;
  for (let from = 0; rows < MAX_ROWS; from += PAGE) {
    const r = await db().from("tips_sent").select("person_id").order("person_id").order("tip").range(from, from + PAGE - 1);
    if (r.error) throw fail("sent");
    for (const x of r.data ?? []) everyone.add(x.person_id as string);
    rows += r.data?.length ?? 0;
    if ((r.data?.length ?? 0) < PAGE) break;
  }

  const done = new Map<string, Promise<Set<TipId>>>();
  const tips: TipResult[] = [];
  for (const tip of TIPS) {
    const total = await db().from("tips_sent").select("person_id", { count: "exact", head: true }).eq("tip", tip.id);
    const latest = await db().from("tips_sent").select("person_id").eq("tip", tip.id).order("sent_at", { ascending: false }).limit(TIPS_RESULTS_SAMPLE);
    if (total.error || latest.error) throw fail(tip.id);
    let didIt = 0;
    const people = (latest.data ?? []).map((x) => x.person_id as string);
    for (const id of people) {
      if (!done.has(id)) done.set(id, tipsDoneBy(id, TIPS.map((t) => t.id)));
      if ((await done.get(id)!).has(tip.id)) didIt++;
    }
    tips.push({ id: tip.id, heading: tip.heading, sent: total.count ?? 0, checked: people.length, didIt, share: people.length ? didIt / people.length : null });
  }
  return { tips, on, reached: everyone.size, stopped, reachedCapped: rows >= MAX_ROWS };
}
