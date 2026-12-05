"use client";
// GLOSSARY: Content, Deck, Deck Template, View Link, Audit Log. "Delete…" on the Content page (spec 0084 ticket C5, which
// follows spec 0065 and the Metrics' dialog): a preview of what can go and why the rest cannot, one tick on purpose, ONE
// record to download, and the words to type. The core decides all of it again; this only asks and shows what it answers.
import { Check, Download } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SCROLLING_DIALOG, SCROLLING_DIALOG_BODY, SCROLLING_DIALOG_TITLE } from "@/app/metrics/[slug]/scrolling-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import type { ContentDeletePlan } from "@ziffr/core/content-delete";
import { deleteContentAction, previewContentDeleteAction } from "./actions";

const TALL = "min-h-11 sm:min-h-9";
type Item = { kind: string; id: number };
const things = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;
const key = (x: Item) => `${x.kind}:${x.id}`;

/** Saves a file the server answered with, under the name it gave. */
async function save(res: Response) {
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "ziffr-record.zip";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The body, made anew each time the dialog opens, so nothing of an earlier turn is left in it. */
function Flow({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const [links, setLinks] = useState(false);
  const [plan, setPlan] = useState<ContentDeletePlan | null>(null);
  const [problem, setProblem] = useState("");
  const [downloaded, setDownloaded] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const asked = useRef(0);
  const picked = items.map(key).join(",");

  const look = useCallback(async (viewLinks: boolean) => {
    const turn = ++asked.current;
    try {
      const r = await previewContentDeleteAction(picked.split(",").map((s) => { const [kind, id] = s.split(":"); return { kind, id: Number(id) }; }), viewLinks);
      if (turn !== asked.current) return;
      if (isActionError(r)) setProblem(r.error); else setPlan(r);
    } catch {
      if (turn === asked.current) setProblem(UNEXPECTED);
    }
  }, [picked]);
  useEffect(() => { void look(false); }, [look]);

  const set = plan ? plan.set.map(key).join(",") : "";
  const ready = Boolean(set) && downloaded === plan?.seen;
  const confirmed = Boolean(plan?.confirm) && (plan!.set.length === 1 ? typed.trim() === plan!.confirm.trim() : typed.trim().toLowerCase() === plan!.confirm.toLowerCase());
  const going = plan?.items.filter((i) => i.deletable) ?? [];
  const staying = plan?.items.filter((i) => !i.deletable) ?? [];

  async function download() {
    if (!plan) return;
    setDownloading(true);
    setProblem("");
    try {
      const res = await fetch(`/content-record?${items.map((i) => `item=${encodeURIComponent(key(i))}`).join("&")}${links ? "&links=1" : ""}`);
      if (!res.ok) { setProblem(res.status < 500 ? await res.text() : UNEXPECTED); return; }
      await save(res);
      setDownloaded(plan.seen);
    } catch {
      setProblem("The record could not be downloaded. Try again.");
    } finally {
      setDownloading(false);
    }
  }

  const remove = () => start(async () => {
    if (!plan) return;
    setProblem("");
    try {
      const r = await deleteContentAction(items, links, typed, plan.seen);
      if (isActionError(r)) { setProblem(r.error); setDownloaded(""); await look(links); return; }
      if (r.failed.length) {
        setProblem(`${r.deleted.length} of ${things(r.deleted.length + r.failed.length)} deleted. ${r.failed.length} stayed: ${[...new Set(r.failed.map((f) => f.why))].join(" ")}`);
        setDownloaded("");
        setTyped("");
        router.refresh();
        return;
      }
      toast.success(`${things(r.deleted.length)} deleted`);
      onClose();
      router.refresh();
    } catch {
      setProblem(UNEXPECTED);
    }
  });

  return (
    <>
      <DialogTitle className={SCROLLING_DIALOG_TITLE}>{plan?.set.length === 1 ? `Delete ${plan.confirm}?` : `Delete ${things(items.length)}?`}</DialogTitle>
      <div className={SCROLLING_DIALOG_BODY}>
        <p className="text-muted-foreground">What you delete goes for good. Snapshots keep their copy of what they showed. Only what you may see is listed.</p>
        {!plan && !problem && <p role="status" className="text-muted-foreground">Looking at what can go…</p>}
        {plan && (
          <>
            {going.length > 0 && (
              <section aria-label="Can be deleted">
                <h3 className="font-medium">Can be deleted: {going.length}</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 [overflow-wrap:anywhere]">{going.map((i) => <li key={key(i)}>{i.name}</li>)}</ul>
              </section>
            )}
            {staying.length > 0 && (
              <section aria-label="Cannot be deleted">
                <h3 className="font-medium">{going.length ? "Stays" : "Cannot be deleted"}: {staying.length}</h3>
                <ul className="mt-1 space-y-2 [overflow-wrap:anywhere]">
                  {staying.map((i) => (
                    <li key={key(i)}>
                      {i.name && <span className="font-medium">{i.name}</span>}
                      {i.reasons.map((r) => <span key={r} className="block text-muted-foreground">{r}</span>)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {(plan.viewLinks > 0 || staying.some((i) => i.reasons.some((r) => r.includes("View Link")))) && (
              <div className="rounded-[var(--radius-control)] border border-border px-3 pb-2">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 font-medium">
                  <Checkbox checked={links} disabled={pending} onCheckedChange={(v) => { const on = v === true; setLinks(on); setProblem(""); setTyped(""); setDownloaded(""); void look(on); }} />
                  <span>Revoke these View Links</span>
                </label>
                <p className="ml-[1.625rem] text-muted-foreground">A deleted deck cannot be shown, so its links stop working.</p>
              </div>
            )}
          </>
        )}
        {plan && plan.set.length > 0 && (
          <>
            <section aria-label="1. Download the record" className="space-y-1.5">
              <h3 className="font-medium">1. Download the record</h3>
              <p className="text-muted-foreground">One ZIP file with everything Ziffr keeps of {plan.set.length === 1 ? "it" : "them"}. Delete unlocks after you download it.</p>
              <Button variant="outline" className={cn(TALL, "w-full sm:w-auto")} disabled={downloading || pending} onClick={() => void download()}>
                <Download aria-hidden /> {downloading ? "Making the file…" : ready ? "Download again" : "Download the record"}
              </Button>
              <p role="status" className="flex items-center gap-1.5">{ready && <><Check aria-hidden className="size-4 shrink-0" /> Downloaded.</>}</p>
            </section>
            <form aria-label="2. Delete" className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (ready && confirmed && !pending) remove(); }}>
              <h3 className="font-medium">2. Delete</h3>
              <Field className="gap-1">
                <FieldLabel htmlFor="delete-content-confirm" className="block font-normal [overflow-wrap:anywhere]">{ready ? <>Type <span className="font-medium">{plan.confirm}</span> to confirm</> : "Download the record first."}</FieldLabel>
                <Input id="delete-content-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} disabled={!ready || pending} autoComplete="off" autoCapitalize="none" spellCheck={false} className="min-h-11 text-base sm:min-h-9 sm:text-sm" />
              </Field>
              <Button type="submit" variant="destructive" className={cn(TALL, "h-auto w-full whitespace-normal sm:w-auto")} disabled={!ready || !confirmed || pending}>
                {pending ? "Working…" : `Delete ${things(plan.set.length)} for good`}
              </Button>
            </form>
          </>
        )}
        {problem && <Alert variant="destructive"><AlertDescription className="[overflow-wrap:anywhere]">{problem}</AlertDescription></Alert>}
      </div>
    </>
  );
}

/** The dialog of "Delete…" on the Content page for the ticked Decks and Deck Templates. */
export function DeleteContentDialog({ items, onClose }: { items: Item[]; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={cn(SCROLLING_DIALOG, "sm:max-w-lg")}>
        <Flow items={items} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}
