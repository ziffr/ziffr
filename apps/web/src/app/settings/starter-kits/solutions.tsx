"use client";
// The installed Kit Solutions (GLOSSARY: Kit Solution) under Installed, and removing one as a whole. Only the Workspaces
// this person belongs to are named; removing needs their ownership of all of them and each name typed, as deleting one does.
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { InstalledSolution } from "@ziffr/core/solutions";
import { removeSolutionAction } from "@/app/pack-actions";
import { useRun } from "@/app/kit-offers/use-run";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/** The list of installed Kit Solutions, each removable as a whole. */
export function Solutions({ solutions }: { solutions: InstalledSolution[] }) {
  const [removing, setRemoving] = useState<InstalledSolution | null>(null);
  if (!solutions.length) return null;
  return (
    <section aria-label="Starter Kits with their own Workspaces">
      <ul className="stock divide-y divide-[var(--border)] rounded-[var(--radius-card)]">
        {solutions.map((s) => {
          const removable = s.others === 0 && s.workspaces.every((w) => w.owner);
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
                <p className="font-medium">{s.name} <span className="fig font-normal text-muted-foreground">{s.version}</span></p>
                <p className="text-xs text-muted-foreground">Workspaces: {s.workspaces.map((w) => w.name).join(", ")}{s.others ? ` and ${s.others} you are not in` : ""}</p>
              </div>
              {removable ? <Button variant="outline" className="max-sm:h-11" onClick={() => setRemoving(s)} aria-label={`Remove ${s.name}`}>Remove</Button>
                : <p className="text-xs text-muted-foreground">Only an Owner of all its Workspaces can remove it.</p>}
            </li>
          );
        })}
      </ul>
      {removing && <RemoveDialog solution={removing} onClose={() => setRemoving(null)} />}
    </section>
  );
}

function RemoveDialog({ solution, onClose }: { solution: InstalledSolution; onClose: () => void }) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const { pending, run } = useRun();
  const router = useRouter();
  const ready = solution.workspaces.every((w) => (typed[w.id] ?? "").trim() === w.name);
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto [overflow-wrap:anywhere]">
        <DialogHeader>
          <DialogTitle>Remove {solution.name}</DialogTitle>
          <DialogDescription>
            This deletes {solution.workspaces.length === 1 ? "the Workspace" : `all ${solution.workspaces.length} Workspaces`} it made, with everything recorded in {solution.workspaces.length === 1 ? "it" : "them"}. It cannot be undone. Kept: this Workspace and its numbers, and the accounts of the people.
          </DialogDescription>
        </DialogHeader>
        {solution.workspaces.map((w) => (
          <label key={w.id} className="block space-y-1 text-sm">
            <span>Type <strong>{w.name}</strong></span>
            <Input className="max-sm:h-11 max-sm:text-base" autoComplete="off" value={typed[w.id] ?? ""} onChange={(e) => setTyped((now) => ({ ...now, [w.id]: e.target.value }))} />
          </label>
        ))}
        <DialogFooter>
          <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button variant="destructive" className="max-sm:h-11" disabled={!ready || pending}
            onClick={() => run(() => removeSolutionAction(solution.id, typed), `${solution.name} removed`, () => { onClose(); router.refresh(); })}>Remove it all</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
