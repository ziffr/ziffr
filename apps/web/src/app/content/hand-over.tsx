"use client";
// GLOSSARY: Content, Share. The question before handing Content over (spec 0084 ticket C4): who takes it, and whether the
// previous owner stays on as Editor (on by default). It names how many things (or whose) and the person, never a thing: what the viewer
// may not see stays a count. The choice is sent to the core, which checks the Role, the Workspace and the person again.
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";

/** A member who can take things over. */
export type Taker = { id: string; name: string };

/** The dialog: pick the new owner, tick whether the previous owner stays Editor, confirm with the count and the name.
 * `run` does the work and answers an error sentence or nothing; the dialog stays open on an error. */
export function HandOverDialog({ subject, takers, exclude, what, onClose, run }: {
  subject: string; takers: Taker[]; exclude?: string; what: string; onClose: () => void;
  run: (toId: string, keepEditor: boolean) => Promise<string | null>;
}) {
  const choices = takers.filter((t) => t.id !== exclude);
  const [to, setTo] = useState("");
  const [keep, setKeep] = useState(true);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const id = useId();
  const toName = choices.find((t) => t.id === to)?.name;
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Hand over {subject}{toName ? ` to ${toName}` : ""}?</DialogTitle>
          <DialogDescription>
            {what} The new owner decides who sees what they now own; Shares stay as they are, and each item keeps a Version and a line in the Audit Log.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <label className="block space-y-1" htmlFor={`${id}-to`}>
            <span className="font-medium">New owner</span>
            <NativeSelect id={`${id}-to`} className="w-full" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Choose a member</option>
              {choices.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </NativeSelect>
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <NativeCheckbox checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            <span>Keep them as Editor</span>
          </label>
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button
            type="button"
            className="min-h-11 sm:min-h-9"
            disabled={!to || pending}
            onClick={() => start(async () => {
              const e = await run(to, keep);
              if (e) setError(e); else onClose();
            })}
          >
            {pending ? "Handing over…" : `Hand over ${subject}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
