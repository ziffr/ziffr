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

/** The two rows of the keep card: each only for who the menu offers it to; nothing at all when neither is allowed. */
export function SettingsDanger({ metricId, name, archive, canDelete }: { metricId: number; name: string; archive: { allowed: boolean; archived: boolean }; canDelete: boolean }) {
  const bringBack = useBringBack(metricId, name);
  const row = "flex flex-wrap items-center justify-between gap-3";
  return (
    <>
      {archive.allowed && (
        <div className={row}>
          <div className="min-w-0">
            <p className="font-semibold">Archive</p>
            <p className="max-w-prose text-muted-foreground">{archive.archived ? "Nobody is asked for it and it takes no values while archived." : "Stops requests and hides it. The values stay."}</p>
          </div>
          <Button variant="outline" className="min-h-11" onClick={archive.archived ? bringBack : () => openDialog("archive")}>
            {archive.archived ? "Bring this Metric back" : "Archive"}
          </Button>
        </div>
      )}
      {canDelete && (
        <div className={row}>
          <div className="min-w-0">
            <p className="font-semibold">Delete</p>
            <p className="max-w-prose text-muted-foreground">Removes the Metric and its values for good. You download a record of them first.</p>
          </div>
          <Button variant="outline" className="min-h-11" onClick={() => openDialog("delete")}>Delete</Button>
        </div>
      )}
    </>
  );
}
