"use client";
// Where used (GLOSSARY): the chart "Where it comes from and where it goes" (spec 0120). Drawn as SVG columns, and on a phone as an
// indented list. It holds only what `metricFlow` cut to this person; opening an input a step further back asks the server nothing.
import Link from "next/link";
import { useState } from "react";
import type { FlowNode, MetricFlow } from "@ziffr/core/metric-flow";
import type { NumberStyle } from "@ziffr/core/number-style";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { boxHeight, boxText, deeperInputs, drawing, hrefFor, leftWords, listSections, showsWhole, SIZE } from "./where-used-layout";

function Box({ node, slug, numberStyle, from, className, style }: { style?: React.CSSProperties; node: FlowNode; slug: string; numberStyle?: NumberStyle; /** What feeds it, said in the list where no line shows it. */ from?: string[]; className?: string }) {
  const { title, detail } = boxText(node, numberStyle);
  const href = node.column === 2 ? null : hrefFor(node, slug);
  const fed = from?.length ? `From: ${from.join(", ")}` : null;
  const body = (
    <>
      <span className={cn("block text-sm font-medium [overflow-wrap:anywhere]", !fed && "line-clamp-2")}>{title}</span>
      <span className={cn("text-xs text-muted-foreground [overflow-wrap:anywhere]", showsWhole(node) ? "block" : "line-clamp-1")}>{detail}</span>
      {fed && <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">{fed}</span>}
    </>
  );
  const box = cn(
    "flex min-h-11 flex-col justify-center overflow-hidden rounded-lg border px-3 py-1.5",
    node.unseen ? "border-dashed bg-muted" : "bg-card text-card-foreground",
    node.column === 2 && "border-2 border-primary",
    className,
  );
  return href ? (
    <Link href={href} style={style} className={cn(box, "hover:border-primary focus-visible:outline-2 focus-visible:outline-ring")} title={`${title}: ${detail}`}>{body}</Link>
  ) : (
    <div style={style} className={box} title={`${title}: ${detail}`}>{body}</div>
  );
}

function Toggle({ node, opened, onToggle, className }: { node: FlowNode; opened: boolean; onToggle: () => void; className?: string }) {
  return (
    <Button type="button" variant="link" size="sm" aria-expanded={opened} onClick={onToggle} className={cn("h-11 justify-start text-xs underline", className)}>
      {opened ? "Hide its inputs" : "Show its inputs"}
      <span className="sr-only">: {boxText(node).title}</span>
    </Button>
  );
}

/** The chart and, on a phone, the list of one Metric's Where used. */
export function WhereUsedChart({ flow, slug, numberStyle }: { flow: MetricFlow; slug: string; numberStyle?: NumberStyle }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => setOpen((was) => { const next = new Set(was); if (!next.delete(id)) next.add(id); return next; });
  const deeper = deeperInputs(flow);
  const { boxes, lines, width, height } = drawing(flow, open, numberStyle);
  return (
    <>
      <div className="overflow-x-auto max-md:hidden" role="group" aria-label="Chart, read from left to right" tabIndex={0}>
        <svg width={width - SIZE.gap + 2} height={height} viewBox={`-1 0 ${width - SIZE.gap + 2} ${height}`} className="block">
          <g fill="none" className="stroke-muted-foreground/60" strokeWidth={1.5} aria-hidden>
            {lines.map((l) => <path key={l.key} d={l.path} />)}
          </g>
          {boxes.map(({ node, x, y, height: h }) => (
            <foreignObject key={node.id} x={x} y={y} width={SIZE.width} height={h}>
              <Box node={node} slug={slug} numberStyle={numberStyle} className="box-border" style={{ height: boxHeight(node, numberStyle) }} />
              {deeper.has(node.id) && <Toggle node={node} opened={open.has(node.id)} onToggle={() => toggle(node.id)} className="px-3" />}
            </foreignObject>
          ))}
        </svg>
      </div>
      <div className="space-y-4 md:hidden">
        {listSections(flow, open).map((section) => (
          <div key={section.title}>
            <h3 className="mb-1.5 text-sm font-semibold">{section.title}</h3>
            <ul className="space-y-1.5">
              {section.rows.map(({ node, depth, from }) => (
                <li key={node.id} style={{ marginLeft: Math.min(depth, 5) * 16 }}>
                  <Box node={node} slug={slug} numberStyle={numberStyle} from={from} />
                  {deeper.has(node.id) && <Toggle node={node} opened={open.has(node.id)} onToggle={() => toggle(node.id)} className="px-3" />}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

/** "And N more" under the chart, opening the list of exactly those. They came with the chart, cut to this person the same way. */
export function LeftOut({ flow, slug, numberStyle }: { flow: MetricFlow; slug: string; numberStyle?: NumberStyle }) {
  const [opened, setOpened] = useState(false);
  const { button, note } = leftWords(flow, opened);
  return (
    <>
      {button && (
        <Button type="button" variant="link" aria-expanded={opened} onClick={() => setOpened(!opened)} className="mt-3 h-auto min-h-11 justify-start px-0 text-left whitespace-normal underline">
          {button}
        </Button>
      )}
      {opened && (
        <ul aria-label="Not in the chart" className="mt-1 grid gap-1.5 md:grid-cols-3">
          {flow.left.map((node) => (
            <li key={node.id}>
              <Box node={node} slug={slug} numberStyle={numberStyle} className="h-full" />
            </li>
          ))}
        </ul>
      )}
      {note && <p className="mt-3 text-sm text-muted-foreground">{note}</p>}
    </>
  );
}
