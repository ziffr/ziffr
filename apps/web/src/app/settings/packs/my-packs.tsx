"use client";
// "My Packs" on the Packs page (spec 0073; GLOSSARY: Pack Draft): the viewer's own Pack Drafts, each with its name,
// version and state (asked of the Marketplace when the list is opened), Continue or Update, Download JSON, Upload changed JSON, Check GitHub for changes and Delete; Create a Pack,
// Upload a JSON file and Import from GitHub make a new one. The list gets names, versions and ids of the viewer's drafts
// only; a draft's file reaches the browser when its creator downloads it.
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removePackDraft } from "@/app/pack-actions";
import { checkDraftStatus, checkDraftStatuses } from "@/app/pack-draft-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import type { PackDraftSummary } from "@ziffr/core/pack-drafts";
import { DraftFile, NewDraft } from "./draft-upload";
import { mayStillChange, PublishDetails, publishStateName } from "./publish-state";

/** The list of the viewer's Pack Drafts. `publishing` is whether the Marketplace may be asked about them. */
export function MyPacks({ drafts, publishing }: { drafts: PackDraftSummary[]; publishing: boolean }) {
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const [deleted, setDeleted] = useState<string[]>([]);
  const left = drafts.filter((d) => !deleted.includes(d.id));
  const asks = publishing && drafts.some((d) => mayStillChange(d.publish));
  // Asked once as the list opens; what cannot be asked stays as it was, with nothing said.
  useEffect(() => {
    if (asks) void checkDraftStatuses().catch(() => undefined);
  }, [asks]);
  const check = (id: string) => start(async () => {
    try {
      unwrap(await checkDraftStatus(id));
    } catch (e) {
      toast.error("The Marketplace could not be asked", { description: shown(e) });
    }
  });
  const remove = async (id: string, name: string) => {
    if (!(await confirm({ title: `Delete ${name}?`, description: "The draft is gone for good. Nothing in the Workspace changes.", confirmLabel: "Delete draft" }))) return;
    start(async () => {
      try {
        unwrap(await removePackDraft(id));
        setDeleted((before) => [...before, id]);
      } catch (e) {
        toast.error("The draft could not be deleted", { description: shown(e) });
      }
    });
  };
  return (
    <section aria-labelledby="my-packs">
      <h2 id="my-packs" className="text-sm font-medium">My Packs</h2>
      <p className="mb-2 text-sm text-muted-foreground">Packs you are making. Only you see them.</p>
      <Link href="/settings/packs/new" className={buttonVariants({ className: "mb-3 h-11" })}>Create a Pack</Link>
      <NewDraft />
      {!left.length ? <p className="text-sm text-muted-foreground">No Pack Draft yet.</p> : (
        <ul className="space-y-3">
          {left.map((d) => {
            const name = d.name ?? "Pack without a name";
            // Spec 0073: a draft never published is continued, a published one is updated.
            const open = d.published ? "Update" : "Continue";
            return (
              <li key={d.id} className="stock flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-card)] p-4 text-sm">
                <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                  <span className="min-w-0 break-words font-medium">{name}</span>
                  {d.version && <span className="fig text-muted-foreground">{d.version}</span>}
                  <span className="text-xs text-muted-foreground">{publishStateName(d.publish)}</span>
                </div>
                {d.publish && <div className="w-full"><PublishDetails status={d.publish} /></div>}
                <DraftFile id={d.id} name={name} fromGithub={d.fromGithub} disabled={pending}>
                  <Link href={`/settings/packs/drafts/${d.id}`} aria-label={`${open} ${name}`} className={buttonVariants({ variant: "outline", className: "h-11" })}>{open}</Link>
                  {publishing && mayStillChange(d.publish) && <Button variant="outline" disabled={pending} aria-label={`Check the status of ${name}`} onClick={() => check(d.id)}>Check status</Button>}
                  <Button variant="outline" disabled={pending} aria-label={`Delete ${name}`} onClick={() => remove(d.id, name)}><Trash2 aria-hidden /> Delete</Button>
                </DraftFile>
              </li>
            );
          })}
        </ul>
      )}
      {dialog}
    </section>
  );
}
