"use client";
// GLOSSARY: Content, View Link. Ticking View Links on the Content page (spec 0084 ticket C3) and revoking them together.
// The checkboxes live in the server page's list and are found by name, as the Metrics list does; only ids are sent and the
// core decides which of them the person may change. Owners and Admins only: the page shows no box to anyone else.
import { useEffect, useState, useTransition } from "react";
import { Link2Off } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { useConfirm } from "@/components/confirm-dialog";
import type { ContentBulkResult } from "@ziffr/core/content-bulk";
import { revokeTickedLinks } from "./actions";

/** The core takes at most this many ids (CONTENT_BULK_MAX); the core module reads the database, so it is not imported here. */
const CONTENT_BULK_MAX = 50;
const NAME = "content-link";
const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[name="${NAME}"]`));

/** Ticks or unticks every box the list shows, then says so once, as a person's own tick does. */
function tickAll(on: boolean) {
  const all = boxes();
  all.forEach((b) => { b.checked = on; });
  all[0]?.dispatchEvent(new Event("change", { bubbles: true }));
}

/** One row's checkbox, 44 px to press. */
export function ContentTick({ id, name }: { id: number; name: string }) {
  return (
    <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <NativeCheckbox name={NAME} value={id} aria-label={`Select ${name}`} />
    </label>
  );
}

/** The bar at the foot of the screen while something is ticked: how many, Clear, and "Revoke View Links…". */
export function ContentBulkBar({ list }: { list: string }) {
  const [ids, setIds] = useState<number[]>([]);
  const [problems, setProblems] = useState<ContentBulkResult[]>([]);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  useEffect(() => {
    const count = () => setIds(boxes().filter((b) => b.checked).map((b) => Number(b.value)));
    count();
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  }, [list]);
  const picked = ids.length;
  const tooMany = picked > CONTENT_BULK_MAX;

  async function revoke() {
    const ok = await confirm({
      title: `Revoke ${picked} View ${picked === 1 ? "Link" : "Links"}?`,
      description: `${picked === 1 ? "This link stops" : `These ${picked} links stop`} working at once for everyone who has ${picked === 1 ? "it" : "them"}. This cannot be undone here; make a new link to share again.`,
      confirmLabel: picked === 1 ? "Revoke View Link" : `Revoke ${picked} View Links`,
    });
    if (!ok) return;
    start(async () => {
      const r = await revokeTickedLinks(ids);
      if ("error" in r) { setMessage(r.error); setProblems([]); return; }
      const bad = r.results.filter((x) => !x.ok);
      setMessage(`${r.done} of ${r.results.length} View ${r.results.length === 1 ? "Link" : "Links"} revoked.`);
      setProblems(bad);
      tickAll(false);
    });
  }

  return (
    <>
      <div className={picked === 0 ? "sr-only" : "stock z-30 rounded-[var(--radius-card)] p-3 text-sm shadow-lg max-md:fixed max-md:inset-x-3 max-md:bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom)+0.5rem)] max-md:grid max-md:grid-cols-2 max-md:items-center max-md:gap-2 md:sticky md:bottom-3 md:mt-3 md:flex md:flex-wrap md:items-center md:gap-x-3 md:gap-y-1"}>
        <span role="status" className="min-w-0 max-md:col-span-2">
          <span className="font-medium">{picked > 0 ? (tooMany ? `${picked} selected. One go holds at most ${CONTENT_BULK_MAX}: untick some.` : `${picked} selected`) : message}</span>
        </span>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-x-3 max-md:contents">
          {picked > 0 && <Button type="button" variant="ghost" className="min-h-11 min-w-11 max-md:order-2 sm:min-h-9" onClick={() => tickAll(false)}>Clear</Button>}
          <Button type="button" variant="outline" className="min-h-11 max-md:order-3 sm:min-h-9" disabled={picked === 0 || tooMany || pending} onClick={revoke}>
            <Link2Off aria-hidden /> Revoke View Links…
          </Button>
        </span>
      </div>
      {picked > 0 && <div aria-hidden className="h-40 md:hidden" />}
      {picked === 0 && (message || problems.length > 0) && (
        <div className="space-y-1 text-sm" role="status">
          <p>{message}</p>
          {problems.length > 0 && <ul className="list-disc pl-5 text-muted-foreground">{problems.map((p) => <li key={p.id}>View Link {p.id}: {p.message}</li>)}</ul>}
        </div>
      )}
      {dialog}
    </>
  );
}
