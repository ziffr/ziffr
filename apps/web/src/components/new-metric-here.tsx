"use client";
// "New Metric" right where a picker asks for one (GLOSSARY: Metric, Slot): a button that opens a name field. It sits inside
// a dialog's form, so it is no form of its own: Enter here makes the Metric and never submits what is around it.
import { Plus } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { isActionError, shown, type ActionError } from "@/lib/action-error";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

/** What a picker needs to offer it: how to make the Metric, and what to do with the one made. `onCreated` answers true
 * when it has chosen the Metric itself; else the picker chooses it in the Slot it was asked from. */
export type NewMetricOffer<M extends { id: number; name: string } = { id: number; name: string }> = {
  create: (name: string) => Promise<M | ActionError>;
  onCreated: (made: M) => boolean | void;
};

/** The button and, once pressed, the name field. `prominent` when there is nothing else to choose. */
export function NewMetricHere({ offer, slot, prominent, onCreated }: { offer: NewMetricOffer; slot: string; prominent: boolean; onCreated: (made: { id: number; name: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const id = useId();
  const close = () => { setOpen(false); setName(""); setError(null); };
  const create = () => {
    if (busy || !name.trim()) return;
    start(async () => {
      try {
        const made = await offer.create(name);
        if (isActionError(made)) return setError(made.error);
        close();
        onCreated(made);
      } catch (e) {
        setError(shown(e));
      }
    });
  };
  if (!open) {
    return (
      <Button type="button" variant={prominent ? "default" : "outline"} className="justify-self-start self-start max-md:min-h-11" aria-label={`New Metric for ${slot}`} onClick={() => setOpen(true)}>
        <Plus aria-hidden /> New Metric
      </Button>
    );
  }
  return (
    <div className="space-y-2 rounded-[var(--radius-control)] border border-input p-2">
      <Label htmlFor={id}>Name of the new Metric</Label>
      <Input
        id={id}
        autoFocus
        value={name}
        maxLength={120}
        className="max-md:h-11 max-md:text-base"
        onChange={(e) => { setName(e.target.value); setError(null); }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          create();
        }}
      />
      <p className="text-xs text-muted-foreground">Nobody is asked for its numbers yet. Set who, the unit and how often on the Metric later.</p>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="max-md:min-h-11" disabled={busy || !name.trim()} onClick={create}>Create Metric</Button>
        <Button type="button" variant="outline" className="max-md:min-h-11" onClick={close}>Cancel</Button>
      </div>
    </div>
  );
}
