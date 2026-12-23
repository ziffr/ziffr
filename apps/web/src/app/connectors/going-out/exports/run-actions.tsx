"use client";
// Run now and Delete for one Scheduled Export (GLOSSARY: Scheduled Export, Export Run; spec 0132). The core checks who may.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteScheduledExport, runExportNow } from "@/app/scheduled-export-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";

/** Writes a run at once. */
export function RunNow({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" className="min-h-11 self-start" disabled={pending} onClick={() => start(async () => {
      try {
        const failed = unwrap(await runExportNow(id));
        if (failed) toast.error("The run failed", { description: failed }); else toast.success("The files are ready");
      } catch (err) { toast.error("Not run", { description: shown(err) }); }
    })}>{pending ? "Writing the files…" : "Run now"}</Button>
  );
}

/** Deletes the Scheduled Export after a yes. */
export function DeleteExport({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  return (
    <>
      <Button type="button" variant="ghost" className="min-h-11 self-start text-destructive" disabled={pending} onClick={async () => {
        if (!(await confirm({ title: `Delete “${name}”?`, description: "No more runs are written. Its stored files and storage login are deleted, and Access Keys for it stop working.", confirmLabel: "Delete Scheduled Export" }))) return;
        start(async () => {
          try { unwrap(await deleteScheduledExport(id)); toast.success("Deleted"); router.push("/connectors/going-out/exports"); } catch (err) { toast.error("Not deleted", { description: shown(err) }); }
        });
      }}>Delete Scheduled Export</Button>
      {dialog}
    </>
  );
}
