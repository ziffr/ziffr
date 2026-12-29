"use client";
// The numbers on a Hierarchy and Item Access (spec 0131; GLOSSARY: Hierarchy Number, Item Access). The core decides who
// may add a number or give access; this only offers the forms.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addNumber, bringBackNumber, changeItemAccess, changeNumber, changeTellLeads, dropNumber } from "@/app/hierarchy-actions";
import { PHONE_BUTTON, PHONE_BUTTON_SM } from "@/app/setup/phone";
import { isActionError, type ActionError } from "@/lib/action-error";
import type { YearStart } from "@ziffr/core/periods";
import { RollUpSetting } from "./rollup";

type Num = { id: string; name: string; rule: "added_up" | "own"; kind: "number" | "rating"; period: string; unit: string; tellLeads: boolean };
type Rolls = { changes: Record<string, { fromPeriod: string; ownCounts: boolean }[]>; today: string; yearStart: YearStart };
type Grant = { itemId: string; personId: string | null; groupId: number | null };

const RULES = { added_up: "Added up from the items below", own: "Each item's own value only" } as const;
const PERIODS = { day: "Day", week: "Week", month: "Month", quarter: "Quarter", year: "Year" } as const;
const OVER_TIME = { sum: "Add them up", average: "Take the average", last: "Take the latest", none: "Never sum them" } as const;

/** One labelled choice from a list of values and words. */
export function Choice({ id, label, value, set, options }: { id: string; label: string; value: string; set: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect id={id} className="w-full" value={value} onChange={(e) => set(e.target.value)}>
        {options.map(([v, words]) => <NativeSelectOption key={v} value={v}>{words}</NativeSelectOption>)}
      </NativeSelect>
    </div>
  );
}

/** Runs one change, confirms it, and keeps its refusal to show. */
export function useChange() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = <T,>(said: string | ((answer: T) => string), change: () => Promise<T | ActionError>, done?: () => void) => start(async () => {
    setError(null);
    const answer = await change();
    if (isActionError(answer)) setError(answer.error);
    else { toast.success(typeof said === "function" ? said(answer) : said); done?.(); }
  });
  return { error, pending, run };
}

/** One attached number, with its change form and the question before it is removed. */
function NumberRow({ hierarchyId, number: n, canChange, rolls }: { hierarchyId: string; number: Num; canChange: boolean; rolls: Rolls }) {
  const [open, setOpen] = useState<"change" | "remove" | null>(null);
  const [name, setName] = useState(n.name);
  const [rule, setRule] = useState<string>(n.rule);
  const [period, setPeriod] = useState(n.period);
  const [unit, setUnit] = useState(n.unit);
  const { error, pending, run } = useChange();
  const show = (next: "change" | "remove" | null) => {
    setName(n.name); setRule(n.rule); setPeriod(n.period); setUnit(n.unit); setOpen(next);
  };
  return (
    <li className="space-y-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words"><span className="font-medium">{n.name}</span> <span className="text-muted-foreground">{[n.unit, PERIODS[n.period as keyof typeof PERIODS], RULES[n.rule]].filter(Boolean).join(" · ")}</span></span>
        <span className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {canChange && <Button type="button" variant="outline" className={PHONE_BUTTON_SM} aria-label={`Change ${n.name}`} onClick={() => show(open === "change" ? null : "change")}>Change</Button>}
          <Button type="button" variant="outline" className={PHONE_BUTTON_SM} aria-label={`Remove ${n.name}`} onClick={() => show(open === "remove" ? null : "remove")}>Remove</Button>
        </span>
      </div>
      {n.rule === "added_up" && <RollUpSetting hierarchyId={hierarchyId} number={n} changes={rolls.changes[n.id] ?? []} today={rolls.today} yearStart={rolls.yearStart} canChange={canChange} />}
      {n.rule === "added_up" && (
        <label className="flex min-h-11 items-start gap-3 py-1">
          <Checkbox className="mt-0.5" checked={n.tellLeads} disabled={pending || (!canChange && !n.tellLeads)} onCheckedChange={(v) => run(v === true ? "Leads will be told." : "Leads will not be told.", () => changeTellLeads({ hierarchyId, numberId: n.id, on: v === true }))} />
          <span>Tell each lead when everything below their item is in</span>
        </label>
      )}
      {!open && error && <p role="alert" className="text-destructive">{error}</p>}
      {open === "change" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor={`name-${n.id}`}>Name of the number</Label>
            <Input id={`name-${n.id}`} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </div>
          {n.kind !== "rating" && (
            <div className="space-y-1">
              <Label htmlFor={`unit-${n.id}`}>Unit (optional)</Label>
              <Input id={`unit-${n.id}`} value={unit} maxLength={20} onChange={(e) => setUnit(e.target.value)} />
            </div>
          )}
          <Choice id={`rule-${n.id}`} label="On the items above" value={rule} set={setRule} options={Object.entries(RULES)} />
          <Choice id={`period-${n.id}`} label="One value per" value={period} set={setPeriod} options={Object.entries(PERIODS)} />
          <p className="text-muted-foreground">The period can only change while nothing is recorded for this number.</p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button type="button" className={PHONE_BUTTON} disabled={pending || !name.trim()} onClick={() => run(n.tellLeads && rule !== n.rule ? "Number changed. The message to leads is now off; turn it on again if you want it." : "Number changed.", () => changeNumber({ hierarchyId, numberId: n.id, name, rule, period, unit }), () => setOpen(null))}>Save the change</Button>
        </div>
      )}
      {open === "remove" && (
        <div className="space-y-3">
          <p>Remove {n.name} from every item? Its recorded values are kept, not deleted, but it no longer shows on the Hierarchy and takes no new values. You can bring it back later.</p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" className={PHONE_BUTTON_SM} disabled={pending} onClick={() => run(n.tellLeads ? "Number removed. The message to leads is now off; turn it on again if you want it." : "Number removed.", () => dropNumber({ hierarchyId, numberId: n.id }), () => setOpen(null))}>Remove the number</Button>
            <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} onClick={() => show(null)}>Keep it</Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** The numbers taken off the Hierarchy, each with the way back. */
function Removed({ hierarchyId, removed, canRestore }: { hierarchyId: string; removed: { id: string; name: string }[]; canRestore: boolean }) {
  const { error, pending, run } = useChange();
  if (!removed.length) return null;
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Removed numbers</p>
      <ul className="divide-y">
        {removed.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0 break-words">{n.name}</span>
            {canRestore && <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} aria-label={`Bring back ${n.name}`} onClick={() => run("Number brought back.", () => bringBackNumber({ hierarchyId, numberId: n.id }))}>Bring back</Button>}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}

/** The numbers attached to the Hierarchy, and the form for another one. */
export function NumbersCard({ hierarchyId, numbers, removed, canAdd, rolls }: { hierarchyId: string; numbers: Num[]; removed: { id: string; name: string }[]; canAdd: boolean; rolls: Rolls }) {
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
            <ul className="divide-y text-sm">
              {numbers.map((n) => <NumberRow key={n.id} hierarchyId={hierarchyId} number={n} canChange={canAdd} rolls={rolls} />)}
            </ul>
          )}
        <Removed hierarchyId={hierarchyId} removed={removed} canRestore={canAdd && numbers.length < 10} />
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
            <Choice id="number-rule" label="On the items above" value={rule} set={setRule} options={Object.entries(RULES)} />
            <Choice id="number-period" label="One value per" value={period} set={setPeriod} options={Object.entries(PERIODS)} />
            <Choice id="number-time" label="Over several periods" value={aggregation} set={setAggregation} options={Object.entries(OVER_TIME)} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="button" className={PHONE_BUTTON} disabled={pending || !name.trim()} onClick={() => run("Number added.", () => addNumber({ hierarchyId, name, rule, period, aggregation, unit }), () => { setName(""); setUnit(""); })}>Add the number</Button>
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
                <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} onClick={() => run("Access removed.", () => changeItemAccess({ hierarchyId, itemId: g.itemId, ...(g.personId ? { personId: g.personId } : { groupId: g.groupId! }), remove: true }))}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
        {canGive && (
          <>
            <Choice id="access-who" label="Person or Group" value={who} set={setWho} options={[["", "Choose"], ...people.map((p): [string, string] => [`p:${p.id}`, p.name]), ...groups.map((g): [string, string] => [`g:${g.id}`, `Group ${g.name}`])]} />
            <Choice id="access-item" label="Item" value={itemId} set={setItemId} options={items.map((i) => [i.id, i.name])} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="button" className={PHONE_BUTTON} disabled={pending || !who || !itemId} onClick={() => run("Access given.", () => changeItemAccess({ hierarchyId, itemId, ...grantee(who) }), () => setWho(""))}>Give access</Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
