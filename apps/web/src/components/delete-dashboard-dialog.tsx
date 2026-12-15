"use client";
// Deleting a dashboard (GLOSSARY: Dashboard): its owner types its name; the core checks it again. Metrics and their values stay.
import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { deleteDashboardAction } from "@/app/dashboards/delete-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Trash2 } from "lucide-react";
import type { MenuEntry } from "./object-toolbar";

/** The dialog that asks for the dashboard's name before it is deleted for good. */
export function DeleteDashboardDialog({ dashboardId, name, onClose }: { dashboardId: number; name: string; onClose: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const field = useId();
  const go = () => start(async () => {
    try {
      unwrap(await deleteDashboardAction(dashboardId, typed));
      toast.success("Dashboard deleted", { description: `${name} and its Snapshots are gone. Your Metrics and their values stay.` });
      router.push("/dashboards");
      router.refresh();
    } catch (e) {
      toast.error("Not deleted", { description: shown(e) });
    }
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="min-w-0 break-words">
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>
            This cannot be undone. Its widgets, Snapshots, Versions, sharing and View Links go with it, and links to it stop working. Your Metrics and their values, saved widgets, templates and decks stay.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); if (typed.trim() && !pending) go(); }} className="space-y-3">
          <label htmlFor={field} className="block text-sm font-medium">Type the dashboard&rsquo;s name to confirm</label>
          <Input id={field} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" maxLength={400} className="h-11 text-base md:h-9 md:text-sm" />
          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button type="submit" className="h-11 bg-destructive text-background shadow-none [text-shadow:none] hover:bg-destructive/90 md:h-9" disabled={pending || typed.trim().normalize("NFC") !== name.trim().normalize("NFC")}>{pending ? "Deleting…" : "Delete dashboard"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The menu entry (after Versions) and its dialog, for the owner outside the demo; both are null for anyone else. */
export function useDeleteDashboard(current: { id: number; name: string; role: string } | null | undefined, demo: boolean): { after: MenuEntry[]; dialog: React.ReactNode } {
  const [open, setOpen] = useState(false);
  if (!current || current.role !== "owner" || demo) return { after: [], dialog: null };
  return {
    after: [{ label: "Delete dashboard…", icon: <Trash2 aria-hidden />, danger: true, onSelect: () => setOpen(true) }],
    dialog: open ? <DeleteDashboardDialog dashboardId={current.id} name={current.name} onClose={() => setOpen(false)} /> : null,
  };
}
