"use client";
// Add, move or end a Hierarchy Item from a month on (spec 0131; GLOSSARY: Hierarchy Item). Earlier months keep their place.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { changeTree } from "@/app/hierarchy-actions";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { isActionError } from "@/lib/action-error";

type Choice = { id: string; name: string };
const WORDS = { add: "Add an item", move: "Move an item", end: "End an item" } as const;
const DONE = { add: "Item added.", move: "Item moved.", end: "Item ended." } as const;

/** One small form for the three changes. The choices are the items in the month shown. */
export function ChangeTree({ hierarchy, month, items, people, me }: { hierarchy: { id: string; version: number }; month: string; items: Choice[]; people: Choice[]; me: string }) {
  const [change, setChange] = useState<keyof typeof WORDS>("add");
  const [from, setFrom] = useState(month);
  const [name, setName] = useState("");
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [parentId, setParentId] = useState("");
  const [ownerId, setOwnerId] = useState(me);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () => start(async () => {
    setError(null);
    const answer = await changeTree({ change, hierarchyId: hierarchy.id, version: hierarchy.version, from, name, itemId, parentId, ownerId });
    if (isActionError(answer)) setError(answer.error);
    else { toast.success(DONE[change]); if (change === "add") setName(""); }
  });

  const field = (id: string, label: string, value: string, set: (v: string) => void, choices: Choice[], top?: string) => (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect id={id} className="w-full" value={value} onChange={(e) => set(e.target.value)}>
        {top && <NativeSelectOption value="">{top}</NativeSelectOption>}
        {choices.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
      </NativeSelect>
    </div>
  );

  return (
    <Card>
      <CardHeader><CardTitle>Change the items</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {field("change", "What to do", change, (v) => { setChange(v as keyof typeof WORDS); setError(null); }, Object.entries(WORDS).map(([id, words]) => ({ id, name: words })))}
        {change === "add" && (
          <div className="space-y-1">
            <Label htmlFor="item-name">Name</Label>
            <Input id="item-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        {change !== "add" && field("item", "Item", itemId, setItemId, items)}
        {change !== "end" && field("parent", "Under", parentId, setParentId, items.filter((i) => change === "add" || i.id !== itemId), "No parent (at the top)")}
        {change === "add" && field("owner", "Owner", ownerId, setOwnerId, people)}
        <div className="space-y-1">
          <Label htmlFor="from">From the month</Label>
          <Input id="from" type="month" value={from} onChange={(e) => setFrom(e.target.value)} />
          <p className="text-sm text-muted-foreground">{change === "end" ? "The item counts until the month before. Earlier months keep it." : "Earlier months stay as they are."}</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="button" className={PHONE_BUTTON} disabled={pending || (change === "add" ? !name.trim() : !itemId)} onClick={save}>{WORDS[change]}</Button>
      </CardContent>
    </Card>
  );
}
