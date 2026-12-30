// Sections for the Practice Workspaces made before the demo's dashboards had them (GLOSSARY: Practice Workspace, Section). A copy made
// now carries them from the demo, so this only works through the Workspaces the migration marked, once. A dashboard is changed only
// while it is as the copy made it: the demo's cards, no Section and no change since. No card is added or removed.
// SECURITY: a job with no person acting. Writes go to marked Practice Workspaces only, and what is written is the fixed headings and
// places of practice-section-places.ts.
import { db } from "./db";
import { PRACTICE_EARLIER_PLACES, PRACTICE_SECTION_PLACES } from "./practice-section-places";
import { insertSealed, openRows } from "./sealed-columns";
import { allRows, mustRead } from "./workspace-data";

/** How long after a copy began a change to a dashboard is still the making of it. */
const MAKING_MS = 15 * 60_000;
/** Workspaces handled per run of the job. */
const PER_RUN = 25;
const UNREAD = "The Sections of a Nordwind Workspace could not be read.";

type Card = { id: number; dashboard_id: number; template: string; key: string };
type Board = { id: number; name: string; owner_id: string; cards: Card[] };

/** A Workspace's dashboards with their cards, each card named by its kind and first Metric. */
async function boards(workspaceId: string): Promise<Board[]> {
  const read = <T>(table: string, columns: string) =>
    allRows<T>((from, to) => mustRead(db().from(table).select(columns).eq("workspace_id", workspaceId).order("id").range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: unknown }>, UNREAD));
  const [dashboards, widgets, metrics] = await Promise.all([
    read<{ id: number; name: string; owner_id: string }>("dashboards", "id, name, owner_id"),
    read<Omit<Card, "key"> & { metric_ids: number[] | null }>("widgets", "id, dashboard_id, template, metric_ids"),
    read<{ id: number; name: string }>("metrics", "id, name"),
  ]);
  const names = new Map((await openRows("metrics", workspaceId, metrics)).map((m) => [Number(m.id), String(m.name)]));
  const cards: Card[] = (await openRows("widgets", workspaceId, widgets)).map((w) => ({
    ...w, key: w.template === "section" ? "" : `${w.template} ${names.get(Number(w.metric_ids?.[0])) ?? ""}`,
  }));
  return dashboards.map((d) => ({ ...d, cards: cards.filter((c) => c.dashboard_id === d.id) }));
}

/** Whether anything of this dashboard was saved after the copy was made. */
async function changedSince(dashboardId: number, made: number): Promise<boolean> {
  const { count, error } = await db().from("versions").select("id", { count: "exact", head: true })
    .eq("object_type", "dashboard").eq("object_id", dashboardId).gt("updated_at", new Date(made + MAKING_MS).toISOString());
  if (error) throw new Error(UNREAD);
  return (count ?? 0) > 0;
}

/** Gives one copy's dashboard its Sections and card places, if its cards are exactly the expected ones and nobody changed it. */
async function place(workspaceId: string, made: number, copy: Board): Promise<boolean> {
  if (copy.cards.some((c) => c.template === "section")) return false;
  const keys = (list: { key: string }[]) => JSON.stringify(list.map((c) => c.key).sort());
  // Today's cards or, in an older copy, the earlier ones: whichever the dashboard holds exactly.
  const match = [PRACTICE_SECTION_PLACES, ...PRACTICE_EARLIER_PLACES]
    .flatMap((places) => (Object.hasOwn(places, copy.name) ? [places[copy.name]!] : []))
    .map((want) => ({ want, cards: want.cards.map(([template, metric, x, y, w, h]) => ({ key: `${template} ${metric}`, x, y, w, h })) }))
    .find((m) => keys(m.cards) === keys(copy.cards));
  if (!match || (await changedSince(copy.id, made))) return false;
  const { want, cards } = match;
  const free = [...copy.cards];
  for (const c of cards) {
    const [own] = free.splice(free.findIndex((f) => f.key === c.key), 1);
    const { error } = await db().from("widgets").update({ x: c.x, y: c.y, w: c.w, h: c.h }).eq("id", own!.id).eq("workspace_id", workspaceId);
    if (error) throw new Error("A card could not be placed.");
  }
  // The headings go in last and in one insert: a dashboard with none is tried again whole.
  await insertSealed("widgets", workspaceId, want.sections.map(([title, y, folded]) => ({
    title, template: "section", metric_ids: [], settings: folded ? { sectionFolded: true } : {},
    x: 0, y, w: 12, h: 1, owner_id: copy.owner_id, dashboard_id: copy.id, saved: false,
  })));
  return true;
}

/** Works through up to 25 marked Practice Workspaces and takes each one's mark off. Returns counts only. */
export async function placePracticeSections(): Promise<{ workspaces: number; dashboards: number; failed: number }> {
  const done = { workspaces: 0, dashboards: 0, failed: 0 };
  const { data: listed, error } = await db().from("workspaces").select("id, created_at").eq("practice_sections_due", true).not("practice_for", "is", null).order("id").limit(PER_RUN);
  if (error) throw new Error(UNREAD);
  if (!listed?.length) return done;
  for (const row of listed) {
    const id = row.id as string;
    try {
      for (const copy of await boards(id)) {
        if (await place(id, Date.parse(row.created_at as string), copy)) done.dashboards++;
      }
      const { error: kept } = await db().from("workspaces").update({ practice_sections_due: false }).eq("id", id);
      if (kept) throw new Error(UNREAD);
      done.workspaces++;
    } catch (e) {
      // It stays marked for the next run.
      done.failed++;
      console.error("Nordwind Workspace: no Sections:", (e as Error).message);
    }
  }
  return done;
}
