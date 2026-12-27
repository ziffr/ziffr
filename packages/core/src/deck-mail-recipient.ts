// Which slides of a Deck Mail its recipient may be given (GLOSSARY: Deck Mail, Total, Snapshot Part; spec 0058, "The same
// rule everywhere"). The file is read as the sender; on top of that a slide showing a number that rests on a closed Total
// is left out whole unless the recipient may see that Total. The rule is that of a Figures Message: a member of the
// Workspace is judged by what they see (the Metric itself and every Metric counted in it), anyone else by what the file
// itself shows (every Metric counted in it is on a slide they get). Visibility: nothing read here leaves the server.
import type { SlideDescription } from "@ziffr/pack/deck-description";
import { visibleMetricIds } from "./access";
import { db } from "./db";
import type { KeptSlideRead } from "./deck-kept-slides";
import type { SlideSource } from "./deck-drawing/slide-type";
import { mayPrint, shows, type Shows } from "./deck-mail-printed";
import { mailboxKey } from "./mail";
import { keptRests } from "./snapshots";
import { readParts } from "./total-parts";
import { restsFor, type Rests } from "./total-views";
import { restsOnTotal } from "./totals";
import type { CanvasData, Metric } from "./types";
import { getMetrics } from "./workspace-data";

/** The Workspace members this address belongs to, as written or as its mailbox (the key Deck Mails count by): none for
 * an outsider, one invited who has not joined included. `exact`: one of them has the address as written. */
async function membersWith(ws: string, email: string): Promise<{ ids: string[]; exact: boolean }> {
  const fail = () => new Error("Who the recipient is could not be read. Try again in a moment.");
  const key = mailboxKey(email);
  const joined = await db().from("memberships").select("user_id").eq("workspace_id", ws);
  if (joined.error) throw fail();
  const ids = joined.data.map((m) => m.user_id);
  const found: string[] = [];
  let exact = false;
  for (let at = 0; at < ids.length; at += 100) {
    const known = await db().from("profiles").select("id, email").in("id", ids.slice(at, at + 100));
    if (known.error) throw fail();
    for (const p of known.data) {
      if (!p.email) continue;
      const same = p.email.toLowerCase() === email.toLowerCase();
      if (same) exact = true;
      if (same || mailboxKey(p.email) === key) found.push(p.id);
    }
  }
  return { ids: found, exact };
}

/** Whether every Total that counts in these periods is open, or every Metric it counts is seen for that period. */
function readable(rests: Rests, metricId: number, periods: readonly string[], open: ReadonlySet<number>, sees: Sees): boolean {
  return periods.every((period) => {
    const on = rests[metricId]?.[period];
    return !on || (on.length > 0 && on.every((r) => open.has(r.total) || r.parts.every((id) => sees(id, period))));
  });
}

/** Whether the recipient sees a Metric's value of a period; without a period, whether they see it at all. */
type Sees = (metricId: number, period?: string) => boolean;

/** What these slides surely print, together. */
function together(printed: Shows[]): Shows {
  const out: Shows = new Map();
  for (const one of printed) {
    for (const [id, periods] of one) out.set(id, new Set([...(out.get(id) ?? []), ...periods]));
  }
  return out;
}

/** Slides that only frame a deck: a file of nothing but these, after others were left out, holds nothing to send. */
const FRAME: ReadonlySet<string> = new Set(["cover", "about", "section-summary"]);

/** The slides of `slides` (already cut to what the file holds) that the address may be given. `full` is the sender's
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

  const [all, totals, members] = await Promise.all([getMetrics(ws), readParts(ws), membersWith(ws, email)]);
  // More than one member behind one mailbox: only what each of them sees.
  const seen = await Promise.all(members.ids.map((id) => visibleMetricIds(ws, id, all)));
  const theirs = seen.length ? new Set([...seen[0]!].filter((id) => seen.every((one) => one.has(id)))) : null;
  const open = new Set(all.filter((m) => m.total?.open).map((m) => m.id));
  // Which rules a slide has to pass, as a member (true) or as anyone else (false). An address that only shares a member's
  // mailbox may be someone else's: both.
  const rules = [...(theirs ? [true] : []), ...(theirs && members.exact ? [] : [false])];

  // What each live number rests on, in every period the file may show. A Total without any period yet is judged by the
  // Metrics it counts from now on.
  const targets = Object.fromEntries([...live.keys()].map((id) => [id, [...(full.targets[id] ?? []), ...(full.projections[id] ?? [])]]));
  const rests = restsFor({ metrics: [...live.values()], series: full.series, targets, pending: {} } as Parameters<typeof restsFor>[0], all, totals);
  /** A live number on this slide. A member is judged in every period, anyone else in those the slide may print. */
  const liveMayRead = (s: SlideDescription, m: Metric, sees: Sees, asMember: boolean): boolean => {
    const periods = Object.keys(rests[m.id] ?? {});
    if (periods.length) return readable(rests, m.id, asMember ? periods : mayPrint(s as SlideSource, m, full), open, sees);
    return !m.total || open.has(m.id) || (totals[m.id] ?? []).every((p) => p.last !== null || sees(p.part));
  };

  // A kept number is judged by what its Snapshot counted then, and only kept numbers of the same Snapshot vouch for it.
  const keptMayRead = new Map<string, (sees: Sees, asMember: boolean) => boolean>();
  const printed = new Map<string, { from: number | null; shows: Shows }>();
  for (const s of slides) {
    const part = parts.get(s.id);
    if (!part) {
      printed.set(s.id, { from: null, shows: shows(s as SlideSource, full) });
      continue;
    }
    if (part.deleted) continue;
    const form = { ...s, type: part.form.type, metrics: part.form.metrics, options: part.form.options } as SlideSource;
    printed.set(s.id, { from: part.snapshot.id, shows: shows(form, part.snapshot.data) });
    const kept = keptOf(s);
    if (!kept) continue;
    const on = await keptRests(ws, part.snapshot.id);
    const periodsOf = (m: Metric, asMember: boolean) => {
      const data = new Set([...(part.snapshot.data.series[m.slug] ?? []), ...(part.snapshot.data.targets[m.id] ?? [])].map((p) => p.period));
      return asMember ? [...data] : mayPrint(form, m, part.snapshot.data).filter((p) => data.has(p));
    };
    keptMayRead.set(s.id, (sees, asMember) => kept.held.every((m) => (!asMember || theirs!.has(m.id)) && periodsOf(m, asMember).every((period) => {
      const rows = on?.[m.id]?.[period];
      // A Total open when it was deleted is no longer in `open`, so it is judged as closed here.
      return Boolean(rows?.length) && rows!.every((r) => open.has(r.total) || r.parts.every((id) => sees(id, period)));
    })));
  }

  // For an outsider, what a slide shows depends on which other slides stay: repeated until nothing more drops out.
  let given = slides;
  for (;;) {
    const of = (from: number | null) => together(given.flatMap((s) => (printed.get(s.id)?.from === from ? [printed.get(s.id)!.shows] : [])));
    const seeing = (from: number | null, asMember: boolean): Sees => {
      if (asMember) return (id) => theirs!.has(id);
      const shown = of(from);
      return (id, period) => (period === undefined ? shown.has(id) : (shown.get(id)?.has(period) ?? false));
    };
    const next = given.filter((s) => rules.every((asMember) => {
      const liveSees = seeing(null, asMember);
      return s.metrics.every((id) => {
        const m = live.get(id);
        return !m || ((!asMember || theirs!.has(id)) && liveMayRead(s, m, liveSees, asMember));
      }) && (keptMayRead.get(s.id)?.(seeing(printed.get(s.id)?.from ?? null, asMember), asMember) ?? true);
    }));
    if (next.length === given.length) break;
    given = next;
  }
  return given.length < slides.length && given.every((s) => FRAME.has(s.type)) ? [] : given;
}
