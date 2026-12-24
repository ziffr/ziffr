// Which slides of a Deck Mail its recipient may be given (GLOSSARY: Deck Mail, Total, Snapshot Part; spec 0058, "The same
// rule everywhere"). The file is read as the sender; on top of that a slide showing a number that rests on a closed Total
// is left out whole unless the recipient may see that Total. The rule is that of a Figures Message: a member of the
// Workspace is judged by what they see (the Metric itself and every Metric counted in it), anyone else by what the file
// itself shows (every Metric counted in it is on a slide they get). Visibility: nothing read here leaves the server.
import type { SlideDescription } from "@ziffr/pack/deck-description";
import { visibleMetricIds } from "./access";
import { db } from "./db";
import type { KeptSlideRead } from "./deck-kept-slides";
import { keptRests } from "./snapshots";
import { readParts } from "./total-parts";
import { restsFor, type Rests } from "./total-views";
import { restsOnTotal } from "./totals";
import type { CanvasData, Metric } from "./types";
import { getMetrics } from "./workspace-data";

/** The Workspace member who has this address, or null: an outsider, one invited who has not joined included. */
async function memberWith(ws: string, email: string): Promise<string | null> {
  const known = await db().from("profiles").select("id").eq("email", email.toLowerCase());
  if (known.error) throw new Error("Who the recipient is could not be read. Try again in a moment.");
  if (!known.data.length) return null;
  const member = await db().from("memberships").select("user_id").eq("workspace_id", ws).in("user_id", known.data.map((k) => k.id as string)).limit(1);
  if (member.error) throw new Error("Who the recipient is could not be read. Try again in a moment.");
  return (member.data[0]?.user_id as string | undefined) ?? null;
}

/** Whether every Total these periods rest on is open, or counted only Metrics the recipient sees. */
function readable(rests: Rests, metricId: number, open: ReadonlySet<number>, sees: (id: number) => boolean): boolean {
  return Object.values(rests[metricId] ?? {}).every((on) => on.length > 0 && on.every((r) => open.has(r.total) || r.parts.every(sees)));
}

/** The slides of `slides` (already cut to what the sender sees) that the address may be given. `full` is the sender's
 * data of their Metrics, `parts` the Snapshot Parts. */
export async function slidesForRecipient(ws: string, email: string, slides: SlideDescription[], full: CanvasData, parts: ReadonlyMap<string, KeptSlideRead>): Promise<SlideDescription[]> {
  const live = new Map(full.metrics.filter(restsOnTotal).map((m) => [m.id, m]));
  const keptOf = (s: SlideDescription) => {
    const part = parts.get(s.id);
    if (!part || part.deleted) return null;
    const held = part.snapshot.data.metrics.filter((m) => part.form.metrics.includes(m.id) && restsOnTotal(m));
    return held.length ? { part, held } : null;
  };
  if (!slides.some((s) => s.metrics.some((m) => live.has(m)) || keptOf(s))) return slides;

  const [all, totals, member] = await Promise.all([getMetrics(ws), readParts(ws), memberWith(ws, email)]);
  const theirs = member ? await visibleMetricIds(ws, member, all) : null;
  const open = new Set(all.filter((m) => m.total?.open).map((m) => m.id));

  // What each live number rests on, in every period the file may show. A Total without any period yet is judged by the
  // Metrics it counts from now on.
  const targets = Object.fromEntries([...live.keys()].map((id) => [id, [...(full.targets[id] ?? []), ...(full.projections[id] ?? [])]]));
  const rests = restsFor({ metrics: [...live.values()], series: full.series, targets, pending: {} } as Parameters<typeof restsFor>[0], all, totals);
  const liveMayRead = (m: Metric, sees: (id: number) => boolean): boolean => {
    if (Object.keys(rests[m.id] ?? {}).length) return readable(rests, m.id, open, sees);
    return !m.total || open.has(m.id) || (totals[m.id] ?? []).every((p) => p.last !== null || sees(p.part));
  };

  // A kept number is judged by what its Snapshot counted then.
  const keptMayRead = new Map<string, (sees: (id: number) => boolean) => boolean>();
  for (const s of slides) {
    const kept = keptOf(s);
    if (!kept) continue;
    const { part, held } = kept;
    const on = await keptRests(ws, part.snapshot.id);
    const periodsOf = (m: Metric) => [...(part.snapshot.data.series[m.slug] ?? []), ...(part.snapshot.data.targets[m.id] ?? [])].map((p) => p.period);
    keptMayRead.set(s.id, (sees) => held.every((m) => (!theirs || theirs.has(m.id)) && periodsOf(m).every((period) => {
      const rows = on?.[m.id]?.[period];
      // A Total open when it was deleted is no longer in `open`, so it is judged as closed here.
      return Boolean(rows?.length) && rows!.every((r) => open.has(r.total) || r.parts.every(sees));
    })));
  }

  // For an outsider, what a slide shows depends on which other slides stay: repeated until nothing more drops out.
  let given = slides;
  for (;;) {
    const shown = new Set(given.flatMap((s) => s.metrics));
    const sees = (id: number) => (theirs ? theirs.has(id) : shown.has(id));
    const next = given.filter((s) => s.metrics.every((id) => {
      const m = live.get(id);
      return !m || ((!theirs || theirs.has(id)) && liveMayRead(m, sees));
    }) && (keptMayRead.get(s.id)?.(sees) ?? true));
    if (next.length === given.length) return next;
    given = next;
  }
}
