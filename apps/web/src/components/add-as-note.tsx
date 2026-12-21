"use client";
// **Add as note** on a Thread reply (GLOSSARY: Thread, Value Note; spec 0064): the reply's words, open to editing, saved
// as a note on the Action's period. Nothing is copied by itself. The dialog says who reads a note, which is more people
// than may read the Thread; the core decides who may write one (value-notes.ts).
import { useState, useTransition } from "react";
import { StickyNote } from "lucide-react";
import { toast } from "sonner";
import { writeNote } from "@/app/value-note-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ValueNoteField } from "@/components/value-note-field";

/** The button under one reply, shown only to someone who may write a note on the period. */
export function AddAsNote({ metricId, metricName, period, periodName, reply, limited }: {
  metricId: number;
  metricName: string;
  period: string;
  periodName: string;
  reply: string;
  /** The Thread is limited to a Group, so the note reaches people the Thread does not. */
  limited: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState(reply);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const done = await writeNote(metricId, period, words);
    if (done && "error" in done) {
      toast.error(done.error);
      return;
    }
    toast.success("Note saved");
    setOpen(false);
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { if (next) setWords(reply); setOpen(next); }}>
      <DialogTrigger render={<Button type="button" size="sm" variant="ghost" className="mt-1 -ml-2 max-md:min-h-11 pointer-coarse:min-h-11" />}>
        <StickyNote /> Add as note
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add as note on {periodName}</DialogTitle>
          <DialogDescription>Everyone who sees {metricName} will read this note.</DialogDescription>
        </DialogHeader>
        {limited && <p role="alert" className="rounded-[var(--radius-control)] border border-destructive p-2.5 text-sm text-destructive">This Thread is limited to a Group. The note is not: people outside the Group who see {metricName} will read these words.</p>}
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <ValueNoteField label="Note" value={words} onChange={(e) => setWords(e.target.value)} autoFocus />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={pending || !words.trim()}>{pending ? "Saving…" : "Save note"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
