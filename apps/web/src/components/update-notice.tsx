"use client";

// The "Update available" entry of a self-hosted Ziffr and the message it opens (GLOSSARY: Update Notice). The server
// decides who is told what: only an Installation Admin is sent a command, and nobody signed out is sent anything.
import { CircleArrowUp } from "lucide-react";
import type { UpdateNotice } from "@ziffr/core/update-check";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SidebarItem } from "@/components/ui/sidebar";

export const UPDATE_LABEL = "Update available";

/** The entry at the foot of the sidebar; shrunk to icons it keeps its name for screen readers and as a tooltip. */
export function UpdateSidebarItem({ onOpen }: { onOpen: () => void }) {
  return <SidebarItem icon={<CircleArrowUp aria-hidden />} label={UPDATE_LABEL} aria-haspopup="dialog" onClick={onOpen} />;
}

/** The message itself: what to run for an Installation Admin, whom to ask for everyone else. */
export function UpdateDialog({ update, open, onOpenChange }: { update: UpdateNotice; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{UPDATE_LABEL}</DialogTitle>
          <DialogDescription>
            Ziffr {update.latest} is available (you have {update.running}).{" "}
            {update.admin ? "To update, run this on the computer where Ziffr is installed:" : "Ask your administrator to update."}
          </DialogDescription>
        </DialogHeader>
        {update.admin && <UpdateCommand {...update.admin} />}
        <DialogFooter>
          <Button variant="outline" className="min-h-11" nativeButton={false} render={<a href={update.notesUrl} target="_blank" rel="noreferrer" />}>What&apos;s new</Button>
          <DialogClose render={<Button className="min-h-11" />}>Close</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The command, which wraps and can be selected whole with one tap, and where to run it. */
export function UpdateCommand({ command, where }: { command: string; where: string }) {
  return (
    <div className="min-w-0 space-y-2">
      <code className="block select-all rounded-md border border-border bg-muted p-3 font-mono text-xs break-all">{command}</code>
      <p className="text-muted-foreground">{where}</p>
    </div>
  );
}
