"use client";
// The numbers on a Hierarchy and Item Access (spec 0131; GLOSSARY: Hierarchy Number, Item Access). The core decides who
// may add a number or give access; this only offers the forms.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addNumber, changeItemAccess } from "@/app/hierarchy-actions";
import { PHONE_BUTTON, PHONE_BUTTON_SM } from "@/app/setup/phone";
import { isActionError } from "@/lib/action-error";

type Num = { id: string; name: string; rule: "added_up" | "own"; period: string; unit: string };
type Grant = { itemId: string; personId: string | null; groupId: number | null };

const RULES = { added_up: "Added up from the items below", own: "Each item's own value only" } as const;
const PERIODS = { day: "Day", week: "Week", month: "Month", quarter: "Quarter", year: "Year" } as const;
const OVER_TIME = { sum: "Add them up", average: "Take the average", last: "Take the latest", none: "Never sum them" } as const;

/** One labelled choice from a list of values and words. */
function Choice({ id, label, value, set, options }: { id: string; label: string; value: string; set: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect id={id} className="w-full" value={value} onChange={(e) => set(e.target.value)}>
        {options.map(([v, words]) => <NativeSelectOption key={v} value={v}>{words}</NativeSelectOption>)}
      </NativeSelect>
    </div>
  );
}

/** Runs one change and keeps its refusal to show. */
function useChange() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (change: () => Promise<unknown>, done?: () => void) => start(async () => {
    setError(null);
    const answer = await change();
    if (isActionError(answer)) setError(answer.error);
    else done?.();
  });
  return { error, pending, run };
}

/** The numbers attached to the Hierarchy, and the form for another one. */
export function NumbersCard({ hierarchyId, numbers, canAdd }: { hierarchyId: string; numbers: Num[]; canAdd: boolean }) {
  const [name, setName] = useState("");
  const [rule, setRule] = useState<string>("added_up");
  const [period, setPeriod] = useState<string>("month");
  const [aggregation, setAggregation] = useState<string>("sum");
  const [unit, setUnit] = useState("");
  const { error, pending, run } = useChange();
  return (
    <Card>
      <CardHeader><CardTitle>Numbers</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {numbers.length === 0
          ? <p className="text-sm text-muted-foreground">No numbers yet. Every item gets one of each number you add.</p>
          : (
            <ul className="space-y-1 text-sm">
              {numbers.map((n) => (
                <li key={n.id} className="break-words"><span className="font-medium">{n.name}</span> <span className="text-muted-foreground">{[n.unit, PERIODS[n.period as keyof typeof PERIODS], RULES[n.rule]].filter(Boolean).join(" · ")}</span></li>
              ))}
            </ul>
          )}
        {canAdd && numbers.length < 10 && (
          <>
            <div className="space-y-1">
              <Label htmlFor="number-name">Name of the number</Label>
              <Input id="number-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="number-unit">Unit (optional)</Label>
              <Input id="number-unit" value={unit} maxLength={20} onChange={(e) => setUnit(e.target.value)} />
            </div>
            <Choice id="number-rule" label="Up the tree" value={rule} set={setRule} options={Object.entries(RULES)} />
            <Choice id="number-period" label="One value per" value={period} set={setPeriod} options={Object.entries(PERIODS)} />
            <Choice id="number-time" label="Over several periods" value={aggregation} set={setAggregation} options={Object.entries(OVER_TIME)} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="button" className={PHONE_BUTTON} disabled={pending || !name.trim()} onClick={() => run(() => addNumber({ hierarchyId, name, rule, period, aggregation, unit }), () => setName(""))}>Add the number</Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Who has access on which item, and the form to give it. */
export function AccessCard({ hierarchyId, items, grants, people, groups, canGive }: { hierarchyId: string; items: { id: string; name: string }[]; grants: Grant[]; people: { id: string; name: string }[]; groups: { id: number; name: string }[]; canGive: boolean }) {
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [who, setWho] = useState("");
  const { error, pending, run } = useChange();
  const itemName = new Map(items.map((i) => [i.id, i.name]));
  const nameOf = (g: Grant) => (g.personId ? people.find((p) => p.id === g.personId)?.name : `Group ${groups.find((x) => x.id === g.groupId)?.name ?? ""}`) ?? "Someone";
  const grantee = (value: string) => (value.startsWith("g:") ? { groupId: Number(value.slice(2)) } : { personId: value.slice(2) });
  return (
    <Card>
      <CardHeader><CardTitle>Who sees what</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">Access on an item shows every number at that item and below, nothing above or beside it.</p>
        {grants.length > 0 && (
          <ul className="space-y-2 text-sm">
            {grants.map((g) => (
              <li key={`${g.itemId} ${g.personId ?? g.groupId}`} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words"><span className="font-medium">{nameOf(g)}</span> <span className="text-muted-foreground">{itemName.get(g.itemId)}</span></span>
                <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} onClick={() => run(() => changeItemAccess({ hierarchyId, itemId: g.itemId, ...(g.personId ? { personId: g.personId } : { groupId: g.groupId! }), remove: true }))}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
        {canGive && (
          <>
            <Choice id="access-who" label="Person or Group" value={who} set={setWho} options={[["", "Choose"], ...people.map((p): [string, string] => [`p:${p.id}`, p.name]), ...groups.map((g): [string, string] => [`g:${g.id}`, `Group ${g.name}`])]} />
            <Choice id="access-item" label="Item" value={itemId} set={setItemId} options={items.map((i) => [i.id, i.name])} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="button" className={PHONE_BUTTON} disabled={pending || !who || !itemId} onClick={() => run(() => changeItemAccess({ hierarchyId, itemId, ...grantee(who) }), () => setWho(""))}>Give access</Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
