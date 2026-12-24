// Promotion (GLOSSARY: Promotion, Dashboard, Deck, Theme, View Design, Widget Template; spec 0136, ticket #3660): what Undo
// refuses for the surfaces and what it cleans up after. A new part that is used, holds data or was changed since stays.
import { isDeepStrictEqual } from "node:util";
import { can, Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertSharedMayShow } from "@ziffr/core/derived-offered";
import { ConfirmNeeded } from "./confirm";
import { assertRevealConfirmed, RevealNeedsConfirm } from "@ziffr/core/reveal-consent";
import { openRows } from "@ziffr/core/sealed-columns";
import { allDeckMetricIds } from "@ziffr/core/visibility";
import { recordVersion } from "@ziffr/core/versions";
import { allRows } from "@ziffr/core/workspace-data";
import { widgetIds } from "./definitions";
import type { PromotionKind } from "./kinds";
import { assertSee } from "./surfaces";
import { without } from "./undo";
import type { Journal } from "./write";

/** The tables a Promotion's Undo handles for the surfaces; what others point at comes last. */
const OWN = ["dashboards", "widgets", "decks", "team_templates", "themes", "view_designs"];
const LOOKS = ["themes", "view_designs"];

type Stored = Record<string, unknown>;
type Row = Stored & { id: number };

const everyRow = (ws: string, table: "dashboards" | "decks" | "widgets", columns: string) =>
  allRows<Row>((from, to) => db().from(table).select(columns).eq("workspace_id", ws).order("id").range(from, to).throwOnError() as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>);

/** Whether a row that stays after this Undo still points at a new Theme or View Design. */
async function stillUsed(ws: string, table: "themes" | "view_designs", id: number, journal: Journal[], skipped: Set<string>): Promise<boolean> {
  const designOf = (settings: unknown) => Number((settings as { design?: { id?: unknown } } | null)?.design?.id);
  const users = table === "themes"
    ? [...(await everyRow(ws, "dashboards", "id, theme_id")).map((r) => ["dashboards", r, Number(r.theme_id)] as const), ...(await everyRow(ws, "decks", "id, theme_id")).map((r) => ["decks", r, Number(r.theme_id)] as const)]
    : (await everyRow(ws, "widgets", "id, settings")).map((r) => ["widgets", r, designOf(r.settings)] as const);
  return users.some(([name, row, uses]) => {
    if (uses !== id) return false;
    const undone = journal.filter((j) => !skipped.has(j.part) && j.table === name && String(j.key.id) === String(row.id));
    if (undone.some((j) => j.op === "insert")) return false;
    // Undo turns it back to something else.
    return !undone.some((j) => j.op === "update" && j.before && (table === "themes" ? "theme_id" in j.before && Number(j.before.theme_id) !== id : "settings" in j.before && designOf(j.before.settings) !== id));
  });
}

/** Adds to `skipped` the surfaces Undo leaves as they are. */
export async function keepSurfaces(actor: Actor, journal: Journal[], skipped: Set<string>, confirmReveal: boolean): Promise<void> {
  const ws = actor.workspaceId;
  const mine = new Set(journal.filter((j) => j.op === "insert" && OWN.includes(j.table)).map((j) => `${j.table}:${j.key.id}`));
  // As on their own pages: Themes and View Designs are changed by those who manage them.
  const manages: Record<string, boolean> = { themes: can(actor, "manage-themes"), view_designs: actor.role === "owner" || actor.role === "admin" };
  const ordered = journal.filter((j) => OWN.includes(j.table)).sort((a, b) => Number(LOOKS.includes(a.table)) - Number(LOOKS.includes(b.table)));
  for (const j of ordered) {
    if (skipped.has(j.part)) continue;
    if (manages[j.table] === false) {
      skipped.add(j.part);
      continue;
    }
    const id = j.key.id as number;
    const now = (await db().from(j.table as "dashboards").select("*").eq("workspace_id", ws).eq("id", id).maybeSingle().throwOnError()).data as Stored | null;
    if (j.op === "insert") {
      if (now && Object.entries(without(j.after)).some(([k, v]) => !isDeepStrictEqual(now[k], v))) skipped.add(j.part);
      if (j.table === "dashboards" && await dashboardUsed(ws, id, mine)) skipped.add(j.part);
      if (j.table === "decks" && await deckUsed(ws, id)) skipped.add(j.part);
      if (LOOKS.includes(j.table) && (now?.is_default || await stillUsed(ws, j.table as "themes", id, journal, skipped))) skipped.add(j.part);
    } else if (j.op === "update" && now) {
      if (j.table === "widgets" && !await mayDrawAgain(actor, now, j.before ?? {}, confirmReveal)) skipped.add(j.part);
      if (j.table === "decks" && !await mayListAgain(actor, now, j.before ?? {}, confirmReveal)) skipped.add(j.part);
      // As on their own pages: a template is its creator's, a Snapshot schedule its Dashboard's owner's.
      if (j.table === "team_templates" && now.owner_id !== actor.personId) skipped.add(j.part);
      if (j.table === "dashboards" && now.owner_id !== actor.personId && ["snapshot_every", "snapshot_wait_days"].some((k) => !isDeepStrictEqual(j.before?.[k], j.after?.[k]))) skipped.add(j.part);
    }
  }
}

async function dashboardUsed(ws: string, id: number, mine: Set<string>): Promise<boolean> {
  const [widgets, snapshots, shares, links] = await Promise.all([
    db().from("widgets").select("id").eq("workspace_id", ws).eq("dashboard_id", id).throwOnError(),
    db().from("dashboard_snapshots").select("id").eq("workspace_id", ws).eq("dashboard_id", id).limit(1).throwOnError(),
    db().from("shares").select("id").eq("workspace_id", ws).eq("object_type", "dashboard").eq("object_id", id).limit(1).throwOnError(),
    db().from("view_links").select("id").eq("workspace_id", ws).eq("object_type", "dashboard").eq("object_id", id).limit(1).throwOnError(),
  ]);
  return Boolean(snapshots.data?.length || shares.data?.length || links.data?.length || (widgets.data ?? []).some((w) => !mine.has(`widgets:${w.id}`)));
}

async function deckUsed(ws: string, id: number): Promise<boolean> {
  const [shares, links, mails] = await Promise.all([
    db().from("shares").select("id").eq("workspace_id", ws).eq("object_type", "deck").eq("object_id", id).limit(1).throwOnError(),
    db().from("view_links").select("id").eq("workspace_id", ws).eq("object_type", "deck").eq("object_id", id).limit(1).throwOnError(),
    db().from("deck_mails").select("deck_id").eq("workspace_id", ws).eq("deck_id", id).limit(1).throwOnError(),
  ]);
  return Boolean(shares.data?.length || links.data?.length || mails.data?.length);
}

/** Holds Metrics Undo would show again to the same sight and confirmation as adding them. */
async function mayShowAgain(actor: Actor, type: "dashboard" | "deck", id: number, owner: string, added: number[], confirmReveal: boolean): Promise<boolean> {
  try {
    await assertSee(actor, [actor.personId, owner], added);
    await assertRevealConfirmed(actor, { type, id }, added, confirmReveal || undefined);
    await assertSharedMayShow(actor.workspaceId, { type, id }, added);
  } catch (e) {
    if (e instanceof RevealNeedsConfirm) throw new ConfirmNeeded("Undo would show more people Metrics on a Dashboard or Deck again: confirm that they will see them.", "reveal");
    if (e instanceof Forbidden || e instanceof Refused) return false;
    throw e;
  }
  return true;
}

/** Whether Undo may put back what a Widget drew before. */
async function mayDrawAgain(actor: Actor, now: Stored, before: Stored, confirmReveal: boolean): Promise<boolean> {
  const ws = actor.workspaceId;
  const open = async (row: Stored) => (await openRows("widgets", ws, [{ ...row } as Row]))[0] as unknown as Stored;
  const drawn = new Set(widgetIds(await open(now)));
  const added = [...new Set(widgetIds(await open({ ...now, ...before })))].filter((id) => !drawn.has(id));
  if (!added.length) return true;
  const board = now.dashboard_id === null ? null : (await db().from("dashboards").select("id, owner_id").eq("workspace_id", ws).eq("id", now.dashboard_id as number).maybeSingle().throwOnError()).data;
  if (board) return mayShowAgain(actor, "dashboard", board.id as number, board.owner_id as string, added, confirmReveal);
  // A saved analysis: its owner's sight only.
  try { await assertSee(actor, [actor.personId], added); } catch (e) { if (e instanceof Forbidden) return false; throw e; }
  return true;
}

/** Whether Undo may put back the slides a Deck had before. */
async function mayListAgain(actor: Actor, now: Stored, before: Stored, confirmReveal: boolean): Promise<boolean> {
  if (!("document" in before)) return true;
  const had = new Set(allDeckMetricIds(now.document, now.made));
  const added = [...new Set(allDeckMetricIds(before.document, now.made))].filter((id) => !had.has(id));
  return !added.length || mayShowAgain(actor, "deck", now.id as number, now.owner_id as string, added, confirmReveal);
}

/** What the history calls each kind of surface. */
const HISTORY: Partial<Record<PromotionKind, { table: string; object: "dashboard" | "deck" | "template" | "theme" | "widget" }>> = {
  dashboard: { table: "dashboards", object: "dashboard" }, deck: { table: "decks", object: "deck" }, template: { table: "team_templates", object: "template" },
  theme: { table: "themes", object: "theme" }, analysis: { table: "widgets", object: "widget" },
};

/** What follows an Undo of one surface part and is not part of the write. */
export async function surfaceUndone(actor: Actor, kind: PromotionKind, mine: Journal[]): Promise<void> {
  const ws = actor.workspaceId;
  const history = HISTORY[kind];
  if (!history) return;
  const widgets = mine.filter((j) => j.table === "widgets");
  if (kind === "dashboard") {
    const gone = widgets.filter((j) => j.op === "insert").map((j) => Number(j.key.id));
    if (gone.length) await db().from("versions").delete().eq("object_type", "widget").in("object_id", gone).throwOnError();
  }
  const own = mine.find((j) => j.table === history.table);
  const id = Number(own?.key.id ?? (widgets[0]?.after ?? widgets[0]?.before)?.dashboard_id);
  if (own?.op !== "insert") {
    await recordVersion(history.object, id, actor.personId, { message: "Promotion undone" });
    return;
  }
  // As a deletion on the part's page does: rows that name it by a number only.
  if (kind === "dashboard" || kind === "deck") {
    for (const table of ["access_requests", "invitation_shares"] as const) await db().from(table).delete().eq("workspace_id", ws).eq("object_type", history.object).eq("object_id", id).throwOnError();
  }
  await db().from("versions").delete().eq("object_type", history.object).eq("object_id", id).throwOnError();
}
