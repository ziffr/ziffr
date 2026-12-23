// One Hierarchy as it stands in a month (spec 0131; GLOSSARY: Hierarchy, Hierarchy Item), with adding, moving and ending
// items from a month on, its numbers, and who has access on which item. Only an Owner or Admin finds the page; the core decides again on every read and change.
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormPage } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PHONE_BUTTON_SM } from "@/app/setup/phone";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { Refused } from "@ziffr/core/actor";
import { featureAccess } from "@ziffr/core/feature-access";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { accessChoices, getHierarchy, hierarchyPeople, inTreeOrder, listItemAccess, listNumbers, listRemovedNumbers, listRollUps, mayUseHierarchies, monthOf, submitterPicks, treeIn } from "@ziffr/ee-hierarchies";
import { ChangeTree } from "./change";
import { AccessCard, NumbersCard } from "./numbers";
import { SubmittersCard } from "./submitters";

export default async function HierarchyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> }) {
  const [demo, actor, { id }, query] = await Promise.all([isDemo(), currentActor(), params, searchParams]);
  if (demo || !mayUseHierarchies(actor)) notFound();
  const [h, people, access, numbers, removed, grants, choices, picks] = await Promise.all([
    getHierarchy(actor, id).catch((e) => { if (e instanceof Refused) notFound(); throw e; }),
    hierarchyPeople(actor),
    featureAccess(actor, "hierarchies"),
    listNumbers(actor, id).catch((e) => { if (e instanceof Refused) notFound(); throw e; }),
    listRemovedNumbers(actor, id).catch((e) => { if (e instanceof Refused) notFound(); throw e; }),
    listItemAccess(actor, id).catch((e) => { if (e instanceof Refused) notFound(); throw e; }),
    accessChoices(actor),
    submitterPicks(actor),
  ]);
  const [rollUps, today, yearStart] = await Promise.all([
    listRollUps(actor, id, numbers.filter((n) => n.rule === "added_up").map((n) => n.id)),
    workspaceToday(actor.workspaceId),
    yearStartOf(actor.workspaceId),
  ]);
  // The month asked for, else this month, else the first month the tree has.
  const first = h.places.map((p) => p.from).sort()[0];
  const now = new Date().toISOString().slice(0, 8) + "01";
  const month = monthOf(query.month) ?? (first && first > now ? first : now);
  const rows = treeIn(h, month);
  // Who submits reaches what is below an item today, whatever month is shown.
  const current = treeIn(h, now).map((r) => ({ id: r.item.id, name: r.item.name }));
  const grantees = new Map([...choices.people.map((p) => [p.id, p.name] as const), ...choices.groups.map((g) => [String(g.id), g.name] as const)]);
  const accessList = inTreeOrder(grants, [...rows.map((r) => r.item.id), ...h.items.map((i) => i.id).filter((id) => !rows.some((r) => r.item.id === id))], (g) => grantees.get(g.personId ?? String(g.groupId)) ?? "");
  return (
    <FormPage title={h.name} keepOnPhone sub="Its items and their owners, month by month.">
      <Card>
        <CardContent className="space-y-4">
          <form className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="month">As it stands in</Label>
              <Input id="month" name="month" type="month" defaultValue={month.slice(0, 7)} />
            </div>
            <Button type="submit" variant="outline" className={PHONE_BUTTON_SM}>Show</Button>
          </form>
          {rows.length === 0
            ? <p className="text-sm text-muted-foreground">No items in that month.</p>
            : (
              <ul className="space-y-1 text-sm">
                {rows.map((r) => (
                  <li key={r.item.id} style={{ paddingLeft: `${(r.level - 1) * 0.75}rem` }} className="break-words">
                    {/* The owner is inside the link, so a short name needs no padding to be a 44 px target. */}
                    <Link href={`/hierarchies/items/${r.item.id}`} className="inline-flex min-h-11 flex-wrap items-center gap-x-1.5"><span className="font-medium underline underline-offset-4">{r.item.name}</span> <span className="text-muted-foreground">{r.item.ownerName ?? "no owner"}</span></Link>
                  </li>
                ))}
              </ul>
            )}
        </CardContent>
      </Card>
      <NumbersCard hierarchyId={h.id} numbers={numbers} removed={removed} canAdd={access.value !== false} rolls={{ changes: rollUps, today, yearStart }} />
      <AccessCard hierarchyId={h.id} items={h.items.map((i) => ({ id: i.id, name: i.name }))} grants={accessList} people={choices.people} groups={choices.groups} canGive={access.value !== false} />
      {numbers.length > 0 && current.length > 0 && <SubmittersCard hierarchyId={h.id} items={current} numbers={numbers.map((n) => ({ id: n.id, name: n.name }))} people={picks} canAdd={access.value !== false} />}
      {access.value !== false && (
        <ChangeTree
          key={`${h.version}-${month}`}
          hierarchy={{ id: h.id, version: h.version }}
          month={month.slice(0, 7)}
          items={rows.map((r) => ({ id: r.item.id, name: r.item.name }))}
          people={people.map((p) => ({ id: p.id, name: p.name }))}
          me={actor.personId!}
        />
      )}
    </FormPage>
  );
}
