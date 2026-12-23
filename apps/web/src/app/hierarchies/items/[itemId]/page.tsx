// One Hierarchy Item and the items directly below it (spec 0131; GLOSSARY: Hierarchy Item, Hierarchy Number), at a link of
// its own. The core returns only what this person may see, and only that is drawn: the path stops where their view does.
import Link from "next/link";
import { notFound } from "next/navigation";
import { gapText } from "@ziffr/core/compare";
import { formatValue, targetText } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { periodLabel } from "@ziffr/core/periods";
import { scaleOf, stepLabel } from "@ziffr/core/rating-scale";
import { Refused } from "@ziffr/core/actor";
import { getItemTable, type ItemTable, type TableRow } from "@ziffr/ee-hierarchies";
import { FormPage } from "@/components/page-templates";
import { Card, CardContent } from "@/components/ui/card";
import { isDemo } from "@/lib/auth";
import { getNumberStyle } from "@/lib/data";
import { cn } from "@/lib/utils";
import { currentActor } from "@/lib/viewer";
import { MissingList } from "./missing-list";

type Shown = NonNullable<ItemTable["number"]>;
const CHIP = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3 text-sm";

const itemHref = (id: string, numberId?: string, period?: string) => {
  const query = new URLSearchParams({ ...(numberId ? { number: numberId } : {}), ...(period ? { period } : {}) }).toString();
  return `/hierarchies/items/${id}${query ? `?${query}` : ""}`;
};

/** The words of the figures of one row, each as text, so the card above and the table below say the same. */
function words(row: TableRow, n: Shown, style: NumberStyle) {
  const scale = scaleOf(n.scale);
  const value = (v: number) => (scale ? stepLabel(scale, v) : formatValue(n, v, style));
  const sum = row.sum;
  const added = !row.hasBelow || !n.addedUp || !sum ? "—" : sum.updating ? "Updating" : sum.value === null ? "Nothing in" : value(sum.value);
  const count = !row.hasBelow || !n.addedUp || !sum ? "—" : sum.updating || sum.countIn === null ? "Updating" : `${sum.countIn} of ${sum.countOf}`;
  const incomplete = row.hasBelow && n.addedUp && (!sum || sum.updating || sum.countIn !== sum.countOf);
  const gap = row.gap !== null ? gapText(n, row.gap, style) : row.target && incomplete ? "Not final" : "—";
  const good = row.gap === null ? null : n.polarity === "higher" ? row.gap >= 0 : n.polarity === "lower" ? row.gap <= 0 : row.gap === 0;
  const own = row.notApplicable ? "Not applicable" : row.own === null ? "—" : `${value(row.own)}${row.ownRollsUp ? " (counts above)" : ""}`;
  const target = row.target ? targetText({ ...n, target_min: row.target.min, target_max: row.target.max, total: undefined }, style) : "—";
  return { added, count, own, target, gap, tone: good === null ? "" : good ? "text-success" : "text-destructive" };
}

/** The count of a row, leading to the list of what is missing while some are. */
function Count({ row, number: n, period, text }: { row: TableRow; number: Shown; period: string; text: string }) {
  const sum = row.sum;
  if (!sum || sum.updating || sum.countIn === null || sum.countIn >= sum.countOf || !row.hasBelow) return text;
  return <Link href={`${itemHref(row.itemId, n.id, period)}&missing=1#missing`} aria-label={`${text} in: what is missing below ${row.name}`} className="relative z-10 -my-3 inline-flex min-h-11 min-w-11 items-center underline underline-offset-4 max-md:justify-end">{text}</Link>;
}

const COLUMNS = "md:grid md:grid-cols-[minmax(0,2fr)_repeat(5,minmax(0,1fr))] md:items-center md:gap-3";

/** The items directly below: a table on a wide screen, one card per item with named figures on a phone. */
function Below({ rows, number: n, style, period }: { rows: TableRow[]; number: Shown; style: NumberStyle; period: string }) {
  const heads = [...(n.addedUp ? ["Added up"] : []), "Own figure", "Target", "Gap", ...(n.addedUp ? ["In"] : [])];
  return (
    <div role="table" aria-label="Directly below">
      <div role="row" className={cn("sr-only pb-2 text-sm text-muted-foreground md:not-sr-only", COLUMNS, !n.addedUp && "md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]")}>
        <span role="columnheader">Directly below</span>
        {heads.map((h) => <span key={h} role="columnheader">{h}</span>)}
      </div>
      {rows.map((row) => {
        const w = words(row, n, style);
        const cells = [...(n.addedUp ? [w.added] : []), w.own, w.target, w.gap, ...(n.addedUp ? [w.count] : [])];
        return (
          <div key={row.itemId} role="row" className={cn("relative border-t py-3 max-md:nth-2:border-t-0 max-md:nth-2:pt-0 hover:bg-muted/50 has-focus-visible:ring-2 has-focus-visible:ring-ring", COLUMNS, !n.addedUp && "md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]")}>
            <span role="rowheader" className="block min-w-0 font-medium break-words">
              <Link href={itemHref(row.itemId, n.id, period)} className="flex min-h-11 items-center outline-none after:absolute after:inset-0">{row.name}{row.hasBelow && <span aria-hidden className="ml-1">›</span>}</Link>
            </span>
            {cells.map((text, i) => (
              <span key={heads[i]} role="cell" className="flex min-w-0 justify-between gap-3 text-sm md:block">
                <span className="text-muted-foreground md:hidden" aria-hidden>{heads[i]}</span>
                <span className={cn("min-w-0 text-right break-words tabular-nums md:text-left", heads[i] === "Gap" && w.tone)}>{heads[i] === "In" ? <Count row={row} number={n} period={period} text={text} /> : text}</span>
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** The current item's own figures, with how complete the added-up one is. */
function Summary({ row, number: n, style, period }: { row: TableRow; number: Shown; style: NumberStyle; period: string }) {
  const w = words(row, n, style);
  const figures: [string, string, string?][] = [
    ...(row.hasBelow && n.addedUp ? [["Added up", w.added], ["In", w.count]] as [string, string][] : []),
    ["Own figure", w.own], ["Target", w.target], ["Gap", w.gap, w.tone],
  ];
  return (
    <Card>
      <CardContent>
        <dl className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 md:grid-cols-5">
          {figures.map(([label, text, tone]) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className={cn("text-lg font-semibold break-words tabular-nums", tone)}>{label === "In" ? <Count row={row} number={n} period={period} text={text} /> : text}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

export default async function HierarchyItemPage({ params, searchParams }: { params: Promise<{ itemId: string }>; searchParams: Promise<{ number?: string | string[]; period?: string | string[]; missing?: string | string[] }> }) {
  const [{ itemId }, query, demo, actor, style] = await Promise.all([params, searchParams, isDemo(), currentActor(), getNumberStyle()]);
  if (demo) notFound();
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const table = await getItemTable(actor, { itemId, numberId: one(query.number), period: one(query.period) }).catch((e) => { if (e instanceof Refused) notFound(); throw e; });
  const { number: n, period, item, below } = table;
  return (
    <FormPage title={item.name} wide keepOnPhone sub={table.hierarchy.name}>
      {table.path.length > 0 && (
        <nav aria-label="Items above">
          <ol className="flex flex-wrap items-center gap-x-2 text-sm">
            {table.path.map((p) => (
              <li key={p.id} className="flex min-w-0 items-center gap-2">
                <Link href={itemHref(p.id, n?.id, period?.start)} className="inline-flex min-h-11 min-w-11 items-center break-words underline underline-offset-4">{p.name}</Link>
                <span aria-hidden className="text-muted-foreground">›</span>
              </li>
            ))}
          </ol>
        </nav>
      )}
      {table.numbers.length > 1 && (
        <nav aria-label="Number" className="flex flex-wrap gap-2">
          {table.numbers.map((x) => <Link key={x.id} href={itemHref(itemId, x.id)} aria-current={x.id === n?.id ? "page" : undefined} className={cn(CHIP, x.id === n?.id && "bg-primary text-primary-foreground")}>{x.name}</Link>)}
        </nav>
      )}
      {!n || !period ? <p className="text-sm text-muted-foreground">No number to show on this item yet.</p> : (
        <>
          <nav aria-label="Period" className="flex items-center gap-2">
            <Link href={itemHref(itemId, n.id, period.previous)} aria-label="Earlier period" className={cn(CHIP, "shrink-0")}>‹</Link>
            <span className="min-w-0 text-sm font-medium break-words">{n.name}, {periodLabel(period.start, n.span, table.yearStart)}</span>
            {period.next && <Link href={itemHref(itemId, n.id, period.next)} aria-label="Later period" className={cn(CHIP, "shrink-0")}>›</Link>}
          </nav>
          <Summary row={item} number={n} style={style} period={period.start} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
            {n.addedUp && <p className="min-w-0 text-muted-foreground">{table.ownCounts ? "Above adds up own figures where given, else what is below." : "Above adds up what is below. Own figures are shown beside."}</p>}
            {item.slug && <Link href={`/metrics/${item.slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4">History and notes of the own figure</Link>}
          </div>
          {one(query.missing) && item.hasBelow && <MissingList actor={actor} itemId={itemId} numberId={n.id} period={period.start} />}
          {below.length > 0
            ? <Card><CardContent><Below rows={below} number={n} style={style} period={period.start} /></CardContent></Card>
            : <p className="text-sm text-muted-foreground">Nothing is below this item.</p>}
        </>
      )}
    </FormPage>
  );
}
