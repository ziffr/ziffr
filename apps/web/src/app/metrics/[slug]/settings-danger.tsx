"use client";
// "Archive and delete", the last group of a Metric's Settings card (GLOSSARY: Archived Metric, Metric): the same two
// actions as the ⋯ menu, under the same conditions and with the same dialogs, which the toolbar owns. The buttons only
// ask the toolbar to open one; the core checks who may archive or delete again.
import { useBringBack } from "./archive-metric";
import { Button } from "@/components/ui/button";

/** The event the toolbar listens for to open its Archive or Delete dialog. */
export const OPEN_METRIC_DIALOG = "ziffr:open-metric-dialog";

/** Asks the toolbar of the page to open a dialog. */
function openDialog(which: "archive" | "delete") {
  window.dispatchEvent(new CustomEvent(OPEN_METRIC_DIALOG, { detail: which }));
}

import { TriangleAlert } from "lucide-react";

/** The group's buttons: each only for who the menu offers it to; nothing at all when neither is allowed. */
export function SettingsDanger({ metricId, name, archive, canDelete }: { metricId: number; name: string; archive: { allowed: boolean; archived: boolean }; canDelete: boolean }) {
  const bringBack = useBringBack(metricId, name);
  if (!archive.allowed && !canDelete) return null;
  return (
    <section aria-label="Archive and delete" className="space-y-4">
      <h2 className="flex items-center gap-2 text-base font-semibold text-destructive"><TriangleAlert aria-hidden className="size-4" /> Danger zone</h2>
      {archive.allowed && (
        <div className="space-y-1.5">
          <Button variant="outline" className="min-h-11 w-full sm:min-h-9 sm:w-auto" onClick={archive.archived ? bringBack : () => openDialog("archive")}>
            {archive.archived ? "Bring this Metric back" : "Archive this Metric…"}
          </Button>
          <p className="max-w-prose text-xs text-muted-foreground">
            {archive.archived
              ? "Nobody is asked for it and it takes no values while archived. Bring it back and it is a Metric in use again."
              : "Its values, history and Versions stay, but nobody is asked for it any more and it takes no values. You can bring it back at any time."}
          </p>
        </div>
      )}
      {canDelete && (
        <div className="space-y-1.5">
          <Button variant="outline" className="min-h-11 w-full border-destructive text-destructive hover:text-destructive sm:min-h-9 sm:w-auto" onClick={() => openDialog("delete")}>
            Delete this Metric…
          </Button>
          <p className="max-w-prose text-xs text-muted-foreground">Removes the Metric and its values for good. You download a record of them first.</p>
        </div>
      )}
    </section>
  );
}
