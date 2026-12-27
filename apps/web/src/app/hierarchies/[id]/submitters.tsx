"use client";
// Who submits for an item and everything below it (spec 0131; GLOSSARY: Submitter). Shows how many numbers would change
// before anything does. The core decides who may; this only offers the form.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changeSubmitters, previewSubmitters } from "@/app/hierarchy-actions";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { isActionError } from "@/lib/action-error";
import { Choice, useChange } from "./numbers";

type Named = { id: string; name: string };
/** The most people one change takes, as for a single Metric. */
const MOST = 20;

/** Adds or removes Submitters on an item and everything below it, for one number or all of them. */
export function SubmittersCard({ hierarchyId, items, numbers, people, canAdd }: { hierarchyId: string; items: Named[]; numbers: Named[]; people: Named[]; canAdd: boolean }) {
  const [mode, setMode] = useState(canAdd ? "add" : "remove");
  const [itemId, setItemId] = useState(items[0].id);
  const [numberId, setNumberId] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [find, setFind] = useState("");
  const [found, setFound] = useState<{ cells: number; of: number } | null>(null);
  const [unlogged, setUnlogged] = useState(false);
  const { error, pending, run } = useChange();
  const remove = mode === "remove";
  const request = { hierarchyId, itemId, numberId: numberId || null, personIds: picked, remove };
  // A changed choice makes the count shown untrue.
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setFound(null); };
  const shown = people.filter((p) => p.name.toLowerCase().includes(find.trim().toLowerCase()));
  const toggle = (id: string, on: boolean) => change(setPicked)(on ? [...picked, id] : picked.filter((x) => x !== id));
  return (
    <Card id="who-submits">
      <CardHeader><CardTitle>Who submits</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">Name people as Submitters on an item and everything below it, so they can send its numbers. Nothing is sent to anyone now. Items added or moved there later are not covered until you run this again.</p>
        <Choice id="submit-mode" label="Change" value={mode} set={change(setMode)} options={[...(canAdd ? [["add", "Add people"] as [string, string]] : []), ["remove", "Remove people"]]} />
        <Choice id="submit-item" label="Item and everything below it" value={itemId} set={change(setItemId)} options={items.map((i) => [i.id, i.name])} />
        <Choice id="submit-number" label="Number" value={numberId} set={change(setNumberId)} options={[["", "All numbers"], ...numbers.map((n): [string, string] => [n.id, n.name])]} />
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">People ({picked.length} of at most {MOST})</legend>
          {people.length > 8 && <Input aria-label="Find a person" placeholder="Find a person" value={find} onChange={(e) => setFind(e.target.value)} />}
          <ul className="max-h-64 overflow-y-auto rounded-md border px-2">
            {shown.map((p) => (
              <li key={p.id}>
                <Label className="flex min-h-11 items-center gap-2 font-normal break-words">
                  <Checkbox checked={picked.includes(p.id)} disabled={!picked.includes(p.id) && picked.length >= MOST} onCheckedChange={(on) => toggle(p.id, on === true)} />
                  {p.name}
                </Label>
              </li>
            ))}
            {shown.length === 0 && <li className="py-3 text-sm text-muted-foreground">Nobody by that name.</li>}
          </ul>
        </fieldset>
        {found && (
          <p role="status" className="text-sm">
            {found.cells === 0
              ? (remove ? "Nothing to change: they are not Submitters on any of these." : "Nothing to change: they already submit for all of these.")
              : `Changes ${found.cells} of the ${found.of} numbers on these items.`}
          </p>
        )}
        {unlogged && <p role="alert" className="text-sm text-destructive">Changed, but not fully logged: the Audit Log is missing some lines of this change.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {found && found.cells > 0
          ? (
            <Button type="button" className={PHONE_BUTTON} disabled={pending} onClick={() => run((done) => { setUnlogged(Boolean(done.unlogged)); return `${remove ? "Removed from" : "Added to"} ${done.cells} ${done.cells === 1 ? "number" : "numbers"}.`; }, () => changeSubmitters(request), () => { setFound(null); setPicked([]); })}>
              {pending ? "Working" : `${remove ? "Remove from" : "Add to"} ${found.cells} ${found.cells === 1 ? "number" : "numbers"}`}
            </Button>
          )
          : (
            <Button type="button" variant="outline" className={PHONE_BUTTON} disabled={pending || !picked.length} onClick={() => run("Checked.", async () => {
              const answer = await previewSubmitters(request);
              if (!isActionError(answer)) setFound(answer);
              return answer;
            })}>{pending ? "Working" : "Preview"}</Button>
          )}
      </CardContent>
    </Card>
  );
}
