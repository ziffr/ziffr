// Sections for the Practice Workspaces made before the demo's dashboards had them (GLOSSARY: Practice Workspace, Section). A copy made
// now carries them from the demo, so this only works through the list the migration left, once. A dashboard is changed only while it is
// as the copy made it: the demo's cards, no Section and no change since. No card is added or removed.
// SECURITY: a job with no person acting. The demo is only read; writes go to listed Practice Workspaces only, and what is written is
// the demo's headings and places.
import { db } from "./db";
import { insertSealed, openRows } from "./sealed-columns";
import { DEMO_WORKSPACE_ID } from "./team";
import { allRows, mustRead } from "./workspace-data";

/** How long after a copy began a change to a dashboard is still the making of it. */
const MAKING_MS = 15 * 60_000;
/** Workspaces handled per run of the job. */
const PER_RUN = 25;
const UNREAD = "The Sections of a Nordwind Workspace could not be read.";

type Card = { id: number; dashboard_id: number; template: string; title: string | null; key: string; settings: { sectionFolded?: boolean }; x: number; y: number; w: number; h: number };
type Board = { id: number; name: string; owner_id: string; cards: Card[] };

/** A Workspace's dashboards with their cards, each card named by its kind and first Metric. */
async function boards(workspaceId: string): Promise<Board[]> {
  const read = <T>(table: string, columns: string) =>
    allRows<T>((from, to) => mustRead(db().from(table).select(columns).eq("workspace_id", workspaceId).order("id").range(from, to), UNREAD));
  const [dashboards, widgets, metrics] = await Promise.all([
    read<{ id: number; name: string; owner_id: string }>("dashboards", "id, name, owner_id"),
    read<Omit<Card, "key"> & { metric_ids: number[] | null }>("widgets", "id, dashboard_id, template, title, metric_ids, settings, x, y, w, h"),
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

/** Gives one copy's dashboard the demo's Sections and card places, if its cards are exactly the demo's and nobody changed it. */
async function place(workspaceId: string, made: number, demo: Board, copy: Board): Promise<boolean> {
  if (copy.cards.some((c) => c.template === "section")) return false;
  const cards = demo.cards.filter((c) => c.template !== "section");
  const keys = (list: Card[]) => JSON.stringify(list.map((c) => c.key).sort());
  if (keys(cards) !== keys(copy.cards) || (await changedSince(copy.id, made))) return false;
  const free = [...copy.cards];
  for (const c of cards) {
    const [own] = free.splice(free.findIndex((f) => f.key === c.key), 1);
    const { error } = await db().from("widgets").update({ x: c.x, y: c.y, w: c.w, h: c.h }).eq("id", own!.id).eq("workspace_id", workspaceId);
    if (error) throw new Error("A card could not be placed.");
  }
  // The headings go in last and in one insert: a dashboard with none is tried again whole.
  await insertSealed("widgets", workspaceId, demo.cards.filter((c) => c.template === "section").map((s) => ({
    title: s.title, template: "section", metric_ids: [], settings: s.settings.sectionFolded ? { sectionFolded: true } : {},
    x: s.x, y: s.y, w: s.w, h: s.h, owner_id: copy.owner_id, dashboard_id: copy.id, saved: false,
  })));
  return true;
}

/** Works through up to 25 listed Practice Workspaces and takes each off the list. Returns counts only. */
export async function placePracticeSections(): Promise<{ workspaces: number; dashboards: number; failed: number }> {
  const done = { workspaces: 0, dashboards: 0, failed: 0 };
  const { data: listed, error } = await db().from("practice_section_queue").select("workspace_id").order("workspace_id").limit(PER_RUN);
  if (error) throw new Error(UNREAD);
  if (!listed?.length) return done;
  const demo = (await boards(DEMO_WORKSPACE_ID)).filter((d) => d.cards.some((c) => c.template === "section"));
  // A demo with no Sections (never filled here) gives nothing to copy: the list waits.
  if (!demo.length) return done;
  for (const row of listed) {
    const id = row.workspace_id as string;
    try {
      const { data: ws, error: unread } = await db().from("workspaces").select("created_at, practice_for").eq("id", id).maybeSingle();
      if (unread) throw new Error(UNREAD);
      if (ws?.practice_for) {
        for (const copy of await boards(id)) {
          const from = demo.find((d) => d.name === copy.name);
          if (from && (await place(id, Date.parse(ws.created_at as string), from, copy))) done.dashboards++;
        }
      }
      const { error: kept } = await db().from("practice_section_queue").delete().eq("workspace_id", id);
      if (kept) throw new Error(UNREAD);
      done.workspaces++;
    } catch (e) {
      // It stays listed for the next run.
      done.failed++;
      console.error("Nordwind Workspace: no Sections:", (e as Error).message);
    }
  }
  return done;
}
