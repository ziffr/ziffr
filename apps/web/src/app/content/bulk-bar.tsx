"use client";
// GLOSSARY: Content, View Link. Ticking View Links, Dashboards and Decks on the Content page (spec 0084 tickets C3 and C4):
// making View Links for Dashboards and Decks, archiving them and
// bringing them back, revoking the links together, or handing the others over. One kind of thing at a time. The checkboxes live in the server
// page's list and are found by name, as the Metrics list does; only ids are sent and the core decides which of them the
// person may change. Owners and Admins only: the page shows no box to anyone else.
import { useEffect, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Link2, Link2Off, Trash2, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { useConfirm } from "@/components/confirm-dialog";
import type { ContentBulkResult } from "@ziffr/core/content-bulk";
import { archiveTicked, handOverTicked, revokeTickedLinks } from "./actions";
import { CreateLinksDialog } from "./create-links";
import { DeleteContentDialog } from "./delete-content";
import { HandOverDialog, type Taker } from "./hand-over";

/** The core takes at most this many ids (CONTENT_BULK_MAX); the core module reads the database, so it is not imported here. */
const CONTENT_BULK_MAX = 50;
const LINK = "content-link";
const ITEM = "content-item";
const boxes = (...names: string[]) => Array.from(document.querySelectorAll<HTMLInputElement>(names.map((n) => `input[name="${n}"]`).join(", ")));

/** Ticks or unticks every box the list shows, then says so once, as a person's own tick does. */
function tickAll(on: boolean) {
  const all = boxes(LINK, ITEM);
  all.forEach((b) => { b.checked = on; });
  all[0]?.dispatchEvent(new Event("change", { bubbles: true }));
}

/** One row's checkbox, 44 px to press: a View Link by its id, a Dashboard or Deck by its kind and id. */
export function ContentTick({ id, name, kind, archived }: { id: number; name: string; kind: "view_link" | "dashboard" | "deck" | "deck_template"; archived?: boolean }) {
  return (
    <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <NativeCheckbox name={kind === "view_link" ? LINK : ITEM} value={kind === "view_link" ? id : `${kind}:${id}`} aria-label={`Select ${name}`} data-archived={archived ? "true" : undefined} />
    </label>
  );
}

/** The bar at the foot of the screen while something is ticked: how many, Clear, "Make View Links…", "Archive", "Bring back", "Revoke View Links…", "Hand over…" and "Delete…", each only when something it applies to is ticked. */
export function ContentBulkBar({ list, takers }: { list: string; takers: Taker[] }) {
  const [ids, setIds] = useState<number[]>([]);
  const [items, setItems] = useState<{ kind: string; id: number }[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [making, setMaking] = useState(false);
  const [handing, setHanding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // How many of the ticked Dashboards and Decks are archived, and what the last "Archive" moved, for its "Undo".
  const [archivedPicked, setArchivedPicked] = useState(0);
  const [undo, setUndo] = useState<{ kind: string; id: number }[]>([]);
  const [problems, setProblems] = useState<ContentBulkResult[]>([]);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  useEffect(() => {
    const count = () => {
      setIds(boxes(LINK).filter((b) => b.checked).map((b) => Number(b.value)));
      const ticked = boxes(ITEM).filter((b) => b.checked);
      setArchivedPicked(ticked.filter((b) => b.dataset.archived).length);
      // A new pick ends the offer to undo the last one.
      if (ticked.length > 0 || boxes(LINK).some((b) => b.checked)) setUndo([]);
      setItems(ticked.map((b) => { const [kind, id] = b.value.split(":"); return { kind, id: Number(id) }; }));
      // The names are already on the page the person sees ("Select Sales board"); they only label the addresses afterwards.
      setNames(Object.fromEntries(ticked.map((b) => [b.value, (b.getAttribute("aria-label") ?? "").replace(/^Select /, "")])));
    };
    count();
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  }, [list]);
  const picked = ids.length + items.length;
  const mixed = ids.length > 0 && items.length > 0;
  const tooMany = picked > CONTENT_BULK_MAX;
  // Only Dashboards and Decks can be handed over; the core says the rest in words, but the button waits for a clean pick.
  const canLink = items.length > 0 && items.every((i) => i.kind === "dashboard" || i.kind === "deck");
  const canHand = items.length > 0 && items.every((i) => i.kind === "dashboard" || i.kind === "deck");

  /** Archives the ticked items, or brings them back; both can be taken back, so neither asks first. */
  function archive(which: { kind: string; id: number }[], archived: boolean, offerUndo: boolean) {
    start(async () => {
      const r = await archiveTicked(which, archived);
      if ("error" in r) { setMessage(r.error); setProblems([]); return; }
      setMessage(`${r.done} of ${r.results.length} ${r.results.length === 1 ? "item" : "items"} ${archived ? "archived" : "brought back"}.`);
      setProblems(r.results.filter((x) => !x.ok).map((x) => ({ id: x.id, ok: false, message: `${x.kind === "deck" ? "Deck" : "Dashboard"} ${x.id}: ${x.message}` })));
      tickAll(false);
      setUndo(offerUndo && archived ? r.results.filter((x) => x.ok).map(({ kind, id }) => ({ kind, id })) : []);
    });
  }

  async function revoke() {
    const n = ids.length;
    const ok = await confirm({
      title: `Revoke ${n} View ${n === 1 ? "Link" : "Links"}?`,
      description: `${n === 1 ? "This link stops" : `These ${n} links stop`} working at once for everyone who has ${n === 1 ? "it" : "them"}. This cannot be undone here; make a new link to share again.`,
      confirmLabel: n === 1 ? "Revoke View Link" : `Revoke ${n} View Links`,
    });
    if (!ok) return;
    start(async () => {
      const r = await revokeTickedLinks(ids);
      if ("error" in r) { setMessage(r.error); setProblems([]); return; }
      const bad = r.results.filter((x) => !x.ok);
      setMessage(`${r.done} of ${r.results.length} View ${r.results.length === 1 ? "Link" : "Links"} revoked.`);
      setProblems(bad.map((p) => ({ ...p, message: `View Link ${p.id}: ${p.message}` })));
      tickAll(false);
    });
  }

  return (
    <>
      <div className={picked === 0 ? "sr-only" : "stock z-30 rounded-[var(--radius-card)] p-3 text-sm shadow-lg max-md:fixed max-md:inset-x-3 max-md:bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom)+0.5rem)] max-md:space-y-2 md:sticky md:bottom-3 md:mt-3 md:flex md:flex-wrap md:items-center md:gap-x-3 md:gap-y-1"}>
        <div className="flex min-w-0 items-center gap-2">
          <span role="status" className="min-w-0 flex-1 font-medium">
            {picked === 0 ? message : tooMany ? `${picked} selected. One go holds at most ${CONTENT_BULK_MAX}: untick some.` : mixed ? `${picked} selected. Choose View Links or Dashboards and Decks, not both.` : `${picked} selected`}
          </span>
          {picked > 0 && <Button type="button" variant="ghost" className="min-h-11 min-w-11 sm:min-h-9 md:hidden" onClick={() => tickAll(false)}>Clear</Button>}
        </div>
        {canHand && !mixed && archivedPicked < items.length && items.some((i) => i.kind === "dashboard") && <p className="text-xs text-muted-foreground md:order-last md:w-full">An archived Dashboard takes and sends no Snapshots.</p>}
        {/* Each button shows only when something it applies to is ticked, so none sits grey without a reason. Two to a row on a phone. */}
        <div className="grid grid-cols-2 gap-2 md:ml-auto md:flex md:flex-wrap md:items-center md:gap-x-3 max-md:[&>button:last-child:nth-child(odd)]:col-span-2 max-md:[&>button]:h-auto max-md:[&>button]:min-w-0 max-md:[&>button]:whitespace-normal">
          {picked > 0 && <Button type="button" variant="ghost" className="hidden min-h-9 md:inline-flex" onClick={() => tickAll(false)}>Clear</Button>}
          {ids.length > 0 && !mixed && (
            <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={tooMany || pending} onClick={revoke}>
              <Link2Off aria-hidden /> Revoke View Links…
            </Button>
          )}
          {canLink && !mixed && (
            <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={tooMany || pending} onClick={() => setMaking(true)}>
              <Link2 aria-hidden /> Make View Links…
            </Button>
          )}
          {canHand && !mixed && (
            <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={tooMany || pending} onClick={() => setHanding(true)}>
              <UserRoundPlus aria-hidden /> Hand over…
            </Button>
          )}
          {canHand && !mixed && archivedPicked < items.length && (
            <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={tooMany || pending} onClick={() => archive(items, true, true)}>
              <Archive aria-hidden /> Archive
            </Button>
          )}
          {canHand && !mixed && archivedPicked > 0 && (
            <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={tooMany || pending} onClick={() => archive(items, false, false)}>
              <ArchiveRestore aria-hidden /> Bring back
            </Button>
          )}
          {items.length > 0 && !mixed && (
            <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={tooMany || pending} onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden /> Delete…
            </Button>
          )}
        </div>
      </div>
      {picked > 0 && <div aria-hidden className="h-40 md:hidden" />}
      {picked === 0 && (message || problems.length > 0) && (
        <div className="space-y-1 text-sm" role="status">
          <p>{message}</p>
          {undo.length > 0 && (
            <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pending} onClick={() => archive(undo, false, false)}>
              <ArchiveRestore aria-hidden /> Undo
            </Button>
          )}
          {problems.length > 0 && <ul className="list-disc pl-5 text-muted-foreground">{problems.map((p, n) => <li key={n}>{p.message}</li>)}</ul>}
        </div>
      )}
      {making && (
        <CreateLinksDialog items={items} names={names} onClose={() => { setMaking(false); tickAll(false); }}
          onDone={(done, total) => { setMessage(`${done} of ${total} View ${total === 1 ? "Link" : "Links"} made.`); setProblems([]); }} />
      )}
      {deleting && <DeleteContentDialog items={items} onClose={() => { setDeleting(false); tickAll(false); }} />}
      {handing && (
        <HandOverDialog
          subject={`${items.length} ${items.length === 1 ? "item" : "items"}`} takers={takers}
          what="Each one moves to the new owner. Only what you may see can be handed over."
          onClose={() => setHanding(false)}
          run={async (toId, keep) => {
            const r = await handOverTicked(items, toId, keep);
            if ("error" in r) return r.error;
            setMessage(`${r.done} of ${r.results.length} ${r.results.length === 1 ? "item" : "items"} handed over.`);
            setProblems(r.results.filter((x) => !x.ok).map((x) => ({ id: x.id, ok: false, message: `${x.kind === "deck" ? "Deck" : "Dashboard"} ${x.id}: ${x.message}` })));
            tickAll(false);
            return null;
          }}
        />
      )}
      {dialog}
    </>
  );
}
