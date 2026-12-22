"use client";
// Where used (GLOSSARY): the chart "Where it comes from and where it goes" (spec 0120). Drawn as SVG columns, and on a phone as an
// indented list. It holds only what `metricFlow` cut to this person; opening an input a step further back asks the server nothing.
import Link from "next/link";
import { useState } from "react";
import type { FlowNode, MetricFlow } from "@ziffr/core/metric-flow";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { boxText, deeperInputs, drawing, hrefFor, listSections, SIZE } from "./where-used-layout";

function Box({ node, slug, from, className }: { node: FlowNode; slug: string; /** What feeds it, said in the list where no line shows it. */ from?: string[]; className?: string }) {
  const { title, detail } = boxText(node);
  const href = node.column === 2 ? null : hrefFor(node, slug);
  const fed = from?.length ? `From: ${from.join(", ")}` : null;
  const body = (
    <>
      <span className={cn("block text-sm font-medium [overflow-wrap:anywhere]", !fed && "line-clamp-2")}>{title}</span>
      <span className="line-clamp-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>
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
    <Link href={href} className={cn(box, "hover:border-primary focus-visible:outline-2 focus-visible:outline-ring")} title={`${title}: ${detail}`}>{body}</Link>
  ) : (
    <div className={box} title={`${title}: ${detail}`}>{body}</div>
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
export function WhereUsedChart({ flow, slug }: { flow: MetricFlow; slug: string }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => setOpen((was) => { const next = new Set(was); if (!next.delete(id)) next.add(id); return next; });
  const deeper = deeperInputs(flow);
  const { boxes, lines, width, height } = drawing(flow, open);
  return (
    <>
      <div className="overflow-x-auto max-md:hidden" role="group" aria-label="Chart, read from left to right" tabIndex={0}>
        <svg width={width - SIZE.gap + 2} height={height} viewBox={`-1 0 ${width - SIZE.gap + 2} ${height}`} className="block">
          <g fill="none" className="stroke-muted-foreground/60" strokeWidth={1.5} aria-hidden>
            {lines.map((l) => <path key={l.key} d={l.path} />)}
          </g>
          {boxes.map(({ node, x, y, height: h }) => (
            <foreignObject key={node.id} x={x} y={y} width={SIZE.width} height={h}>
              <Box node={node} slug={slug} className="box-border h-[76px]" />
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
                <li key={node.id} style={{ marginLeft: depth * 16 }}>
                  <Box node={node} slug={slug} from={from} />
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
