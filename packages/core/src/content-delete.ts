// Deleting Content (GLOSSARY: Content, Deck, Deck Template, View Link, Audit Log; spec 0084 part C, ticket C5, which follows
// spec 0065): an Owner or Admin, or a Member for their own, previews what can go and why the rest cannot, ticks on purpose
// the one change Ziffr may make (revoke the View Links that show a deck), downloads ONE record of exactly that set, and only
// then deletes. The download is written in the Audit Log with its fingerprint; the deletion builds the record again and asks
// the Audit Log for that fingerprint, so it is allowed only while nothing changed. Each item goes through the kind's own
// delete operation (`deleteDeck`, `deleteTemplate`) and gets its own Audit Log line.
// Visibility is the product: only what the actor may see is read or named, a missing, foreign and hidden id answer in the
// same words, an Owner or Admin gains no sight (another person's private deck is never named, previewed or deleted), and no
// Audit Log line or answer carries a name that is not the actor's to see. Kinds without a delete operation of their own
// (Dashboards, View Links, Snapshots, Findings) are refused for every id: see `DELETE_KINDS`.
import { createHash } from "node:crypto";
import { visibleDecks } from "./access";
import { Forbidden, Refused, type Actor } from "./actor";
import { audit, auditOrRefuse } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { ownersAmong } from "./content-handover";
import { deleteDeck } from "./decks";
import { MADE_DECKS_ON } from "./made-decks-on";
import { recordDownloaded, RECORD_HOURS } from "./metric-record";
import { ServerFault } from "./server-fault";
import { deleteTemplate } from "./templates";
import { zipFile } from "./zip";

/** The most items one deletion takes. */
export const CONTENT_DELETE_MAX = 50;
/** The kinds of Content that have a delete operation of their own. Dashboards have none from this page, a View Link is
 * revoked and not deleted, a Snapshot is deleted only by its dashboard's owner and carries sealed data, a Finding is a
 * part of a dashboard: all are refused here, with a plain sentence. */
export const DELETE_KINDS = ["deck", "deck_template"] as const;
/** One kind of Content that can be deleted. */
export type DeleteKind = (typeof DELETE_KINDS)[number];
/** The tick: also revoke the View Links that show a deck, which stop working with it. */
export type ContentDeleteChoices = { viewLinks: boolean };
/** One item in the preview. `name` is only ever one the actor may see. */
export type PlannedContent = { kind: DeleteKind; id: number; name: string; deletable: boolean; reasons: string[] };
/** The preview: every item, which of them can go, how many View Links stand in the way or would be revoked, the words to
 * type, and the fingerprint (`seen`) the deletion must be given back. */
export type ContentDeletePlan = { items: PlannedContent[]; set: { kind: DeleteKind; id: number }[]; viewLinks: number; confirm: string; seen: string };
/** What was deleted, and the one item that stopped the rest if any (the others are reported, never hidden). */
export type ContentDeleteResult = { deleted: { kind: DeleteKind; id: number }[]; failed: { kind: DeleteKind; id: number; why: string }[]; revokedLinks: number };

const NOT_YOURS = "Not found, or you may not delete it.";
const NO_KIND = "This kind of item cannot be deleted from here yet.";
const UNREAD = "Ziffr could not read what it needs to check this. Nothing was changed. Try again in a moment.";
const sha = (parts: unknown) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const keyOf = (x: { kind: string; id: number }) => `${x.kind}:${x.id}`;

/** The person, not a key, in a Workspace that is not the demo; the shape of the items and the ticks; nothing else is read. */
function asked(actor: Actor, items: unknown, choices: unknown): { wanted: { kind: string; id: number }[]; tick: ContentDeleteChoices } {
  if (actor.key || !actor.personId || !actor.workspaceId) throw new Forbidden();
  if (actor.role === "guest") throw new Forbidden();
  if (!Array.isArray(items) || items.length === 0 || items.length > CONTENT_DELETE_MAX) throw new Refused(`Choose between 1 and ${CONTENT_DELETE_MAX} items.`);
  const wanted: { kind: string; id: number }[] = [];
  for (const x of items as { kind?: unknown; id?: unknown }[]) {
    if (!x || typeof x !== "object" || typeof x.kind !== "string" || x.kind.length > 20 || !Number.isInteger(x.id) || (x.id as number) < 1 || (x.id as number) >= 2 ** 31) throw new Refused(`Choose between 1 and ${CONTENT_DELETE_MAX} items.`);
    if (!wanted.some((w) => w.kind === x.kind && w.id === x.id)) wanted.push({ kind: x.kind, id: x.id as number });
  }
  const c = (choices && typeof choices === "object" ? choices : {}) as { viewLinks?: unknown };
  return { wanted, tick: { viewLinks: c.viewLinks === true } };
}

type Facts = {
  /** What the actor may see and delete: the owner's own, or any they see as an Owner or Admin. */
  rows: Map<string, { kind: DeleteKind; id: number; name: string; document: unknown }>;
  /** Live View Links by deck id. */
  links: Map<number, number[]>;
};

/** Reads, in this Workspace only, the decks and deck templates among the wanted ones that the actor may see and delete. */
async function facts(actor: Actor, wanted: { kind: string; id: number }[]): Promise<Facts> {
  const ws = actor.workspaceId;
  const manager = actor.role === "owner" || actor.role === "admin";
  const rows: Facts["rows"] = new Map();
  // As hand-over (content-handover.ts): only an Owner deletes an Owner's things. A lookup that fails throws, so it fails closed.
  const mayTake = async (ownerIds: string[]): Promise<(o: string) => boolean> => {
    if (actor.role !== "admin") return () => true;
    const owners = await ownersAmong(ws, [...new Set(ownerIds)]);
    return (o) => o === actor.personId || !owners.has(o);
  };
  const deckIds = wanted.filter((w) => w.kind === "deck").map((w) => w.id);
  const tplIds = wanted.filter((w) => w.kind === "deck_template").map((w) => w.id);
  if (deckIds.length) {
    // Only decks the actor sees: an Owner or Admin has no more sight than a Member here.
    const seen = new Map((await visibleDecks(ws, actor.personId, undefined, true, true)).map((d) => [d.id, d]));
    const { data, error } = await db().from("decks").select("id, name, owner_id, document").eq("workspace_id", ws).in("id", deckIds);
    if (error) throw new ServerFault(UNREAD);
    const may = await mayTake((data ?? []).map((d) => d.owner_id as string));
    for (const d of data ?? []) {
      const s = seen.get(d.id as number);
      if (s && may(d.owner_id as string) && (d.owner_id === actor.personId || manager)) rows.set(`deck:${d.id}`, { kind: "deck", id: d.id as number, name: String(d.name), document: d.document });
    }
  }
  if (tplIds.length) {
    const { data, error } = await db().from("team_templates").select("id, name, owner_id, body, slots, kind").eq("workspace_id", ws).eq("kind", "deck").in("id", tplIds);
    if (error) throw new ServerFault(UNREAD);
    // Deck templates are open to every member, as the list shows them; a made one is left out while made decks are off.
    const tpls = (data ?? []) as { id: number; name: string; owner_id: string; body: { made?: unknown } | null; slots: unknown }[];
    const may = await mayTake(tpls.map((t) => t.owner_id));
    for (const t of tpls) {
      if (!MADE_DECKS_ON && t.body?.made) continue;
      if (!may(t.owner_id)) continue;
      if (t.owner_id === actor.personId || manager) rows.set(`deck_template:${t.id}`, { kind: "deck_template", id: t.id, name: String(t.name), document: { body: t.body, slots: t.slots } });
    }
  }
  const links = new Map<number, number[]>();
  const shown = [...rows.values()].filter((r) => r.kind === "deck").map((r) => r.id);
  if (shown.length) {
    const today = new Date().toISOString().slice(0, 10);
    const { data, error } = await db().from("view_links").select("id, object_id").eq("workspace_id", ws).eq("object_type", "deck").in("object_id", shown).is("revoked_at", null).gte("expires_at", today);
    if (error) throw new ServerFault(UNREAD);
    for (const l of data ?? []) links.set(l.object_id as number, [...(links.get(l.object_id as number) ?? []), l.id as number]);
  }
  return { rows, links };
}

function planFrom(wanted: { kind: string; id: number }[], f: Facts, tick: ContentDeleteChoices): ContentDeletePlan {
  const items: PlannedContent[] = [];
  const set: { kind: DeleteKind; id: number }[] = [];
  let viewLinks = 0;
  for (const w of wanted) {
    const r = (DELETE_KINDS as readonly string[]).includes(w.kind) ? f.rows.get(keyOf(w)) : undefined;
    // Not a kind with a delete operation, hidden, foreign and missing: all the same plain words, and never a name.
    if (!r) { items.push({ kind: w.kind as DeleteKind, id: w.id, name: "", deletable: false, reasons: [(DELETE_KINDS as readonly string[]).includes(w.kind) ? NOT_YOURS : NO_KIND] }); continue; }
    const live = r.kind === "deck" ? (f.links.get(r.id)?.length ?? 0) : 0;
    const reasons = live && !tick.viewLinks ? [`${live === 1 ? "A View Link" : `${live} View Links`} that still ${live === 1 ? "works shows" : "work show"} it. Tick “Revoke these View Links” to include it.`] : [];
    items.push({ kind: r.kind, id: r.id, name: r.name, deletable: reasons.length === 0, reasons });
    if (!reasons.length) { set.push({ kind: r.kind, id: r.id }); viewLinks += live; }
  }
  set.sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
  const confirm = set.length === 1 ? items.find((i) => i.deletable)!.name : `delete ${set.length} items`;
  const seen = sha([set.map(keyOf), tick.viewLinks, [...f.rows.values()].filter((r) => set.some((s) => keyOf(s) === keyOf(r))).map((r) => [keyOf(r), r.name])]);
  return { items, set, viewLinks, confirm: set.length ? confirm : "", seen };
}

/** What deleting these items would do with this tick: which can go, why the others cannot, how many View Links would be
 * revoked. Reading only; an item the actor may not see answers as one that is not there. */
export async function previewContentDelete(actor: Actor, items: unknown, choices: unknown = {}): Promise<ContentDeletePlan> {
  const { wanted, tick } = asked(actor, items, choices);
  return planFrom(wanted, await facts(actor, wanted), tick);
}

/** The record of exactly this set as it is now: one JSON file per item, its fingerprint over all of them. */
async function recordOf(f: Facts, set: { kind: DeleteKind; id: number }[]): Promise<{ files: { name: string; text: string }[]; digest: string }> {
  const files = set.map((s) => {
    const r = f.rows.get(keyOf(s))!;
    return { name: `${s.kind === "deck" ? "decks" : "deck-templates"}/${s.id}.json`, text: JSON.stringify({ kind: s.kind, id: s.id, name: r.name, content: r.document }, null, 2) };
  });
  return { files, digest: sha(files.map((x) => [x.name, x.text])) };
}

/** The record of the previewed set as a ZIP file, written in the Audit Log with its fingerprint, which unlocks deleting exactly
 * this set for 24 hours while it stays as it is. Nobody gets a file that is not theirs to see. */
export async function exportContentRecord(actor: Actor, items: unknown, choices: unknown = {}): Promise<{ zip: Buffer; filename: string }> {
  refuseInDemo(actor);
  const { wanted, tick } = asked(actor, items, choices);
  const f = await facts(actor, wanted);
  const plan = planFrom(wanted, f, tick);
  if (!plan.set.length) throw new Refused("There is nothing here that can be deleted, so there is no record to download.");
  const record = await recordOf(f, plan.set);
  const at = new Date();
  const readme = ["Ziffr: the record of Content, downloaded before deleting it.", `Made on ${at.toISOString()}.`, "", ...plan.set.map((s) => `${s.kind === "deck" ? "decks" : "deck-templates"}/${s.id}.json  ${f.rows.get(keyOf(s))!.name.replace(/[\r\n]+/g, " ")}`), "", "Each file holds what Ziffr keeps of the item. Ziffr cannot read this file back in.", ""].join("\r\n");
  const zip = zipFile([{ name: "README.txt", data: Buffer.from(readme, "utf8") }, ...record.files.map((x) => ({ name: x.name, data: Buffer.from(x.text, "utf8") }))], at);
  // No file leaves Ziffr without its line in the Audit Log, and without that line nothing can be deleted. No names in it.
  await auditOrRefuse(actor, { kind: "export.content_record", object: { type: "workspace", id: actor.workspaceId }, details: { items: plan.set.length, record: record.digest } });
  return { zip, filename: `ziffr-record-${plan.set.length}-${plan.set.length === 1 ? "item" : "items"}-${at.toISOString().slice(0, 10)}.zip` };
}

/** Deletes exactly the items previewed with this tick (`seen` is the preview's fingerprint), once `confirm` is what the person
 * typed and the record of exactly this set was downloaded and still is what the items hold. Each item goes through its own
 * delete operation and gets its own Audit Log line; one that fails never hides the rest. Nothing changes when any check fails. */
export async function deleteContent(actor: Actor, input: { items: unknown; choices?: unknown; confirm: unknown; seen: unknown }): Promise<ContentDeleteResult> {
  refuseInDemo(actor);
  if (!input || typeof input !== "object") throw new Forbidden();
  const { wanted, tick } = asked(actor, input.items, input.choices);
  const f = await facts(actor, wanted);
  const plan = planFrom(wanted, f, tick);
  if (!plan.set.length) throw new Refused("There is nothing here that can be deleted.");
  if (typeof input.seen !== "string" || input.seen !== plan.seen) throw new Refused("Something changed since you looked. Look again.");
  const typed = typeof input.confirm === "string" ? input.confirm.trim() : "";
  const ok = plan.set.length === 1 ? typed === plan.confirm.trim() : typed.toLowerCase() === plan.confirm.toLowerCase();
  if (!ok) throw new Refused(`Type ${plan.confirm} to confirm.`);
  const record = await recordOf(f, plan.set);
  const downloaded = await recordDownloaded(actor, record.digest, Date.now(), "export.content_record");
  if (downloaded === "no") throw new Refused("Download the record first.");
  if (downloaded === "changed") throw new Refused(`Something changed since you downloaded the record, or it is more than ${RECORD_HOURS} hours old. Download it again.`);

  const result: ContentDeleteResult = { deleted: [], failed: [], revokedLinks: 0 };
  for (const s of plan.set) {
    try {
      // The links go first and only with the tick: a link to a deleted deck would otherwise be left to stop by itself.
      if (s.kind === "deck" && tick.viewLinks) {
        const ids = f.links.get(s.id) ?? [];
        if (ids.length) {
          const { data } = await db().from("view_links").update({ revoked_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).eq("object_type", "deck").eq("object_id", s.id).in("id", ids).is("revoked_at", null).select("id");
          for (const l of data ?? []) { await audit(actor, { kind: "view_link.revoked", object: { type: "deck", id: s.id }, details: { link_id: l.id as number, via: "content_delete" } }); result.revokedLinks += 1; }
        }
      }
      const manager = actor.role === "owner" || actor.role === "admin";
      if (s.kind === "deck") await deleteDeck(actor, s.id, { manager });
      else await deleteTemplate(actor, s.id, { manager });
      await audit(actor, { kind: "content.deleted", object: s.kind === "deck" ? { type: "deck", id: s.id } : { type: "workspace", id: actor.workspaceId }, details: { content_kind: s.kind, content_id: s.id } });
      result.deleted.push(s);
    } catch (e) {
      // A refusal is said in plain words; anything else is a fault for this one, never for the rest.
      result.failed.push({ ...s, why: e instanceof Forbidden ? NOT_YOURS : e instanceof Refused ? e.message : "Could not be deleted. Try again." });
    }
  }
  return result;
}
