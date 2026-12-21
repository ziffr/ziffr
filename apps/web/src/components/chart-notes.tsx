"use client";
// The mark on a chart point that has a note, its popup, and the short labels (GLOSSARY: Value Note, Widget; spec 0064).
// A filled square above the point, so it is never taken for the dashed ring of an Action. The words shown are only
// those the core gave this person (chart-notes.ts).
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ReferenceDot } from "recharts";
import { ValueNoteText, type NoteNumbers } from "@/components/value-note";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { periodRecordUrl } from "@/lib/period-record-url";
import type { ChartNotes } from "@ziffr/core/chart-notes";
import type { Metric } from "@ziffr/core/types";

/** How a chart shows notes: the mark alone, the mark with short labels and numbers, or not at all. */
export type NoteMode = "hover" | "chart" | "off";

type Open = { period: string; anchor: Element; by: "hover" | "focus" | "press" };

/** Which note is open: by pointer or focus it goes when they do, by press it stays until dismissed. */
export function useNotePopup() {
  const [open, setOpen] = useState<Open | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Set while focus is handed back to a mark after Escape, so that does not open it again.
  const quiet = useRef(false);
  const hold = () => clearTimeout(timer.current);
  useEffect(() => hold, []);
  return {
    open,
    hold,
    show: (next: Open) => {
      if (quiet.current && next.by === "focus") return;
      hold();
      setOpen((o) => (o?.by === "press" && next.by !== "press" && o.period === next.period ? o : next));
    },
    leave: () => {
      hold();
      timer.current = setTimeout(() => setOpen((o) => (o?.by === "press" ? o : null)), 200);
    },
    close: (refocus?: boolean) => {
      hold();
      if (refocus && open) {
        quiet.current = true;
        (open.anchor as SVGElement).focus?.();
        quiet.current = false;
      }
      setOpen(null);
    },
  };
}
type NotePopupState = ReturnType<typeof useNotePopup>;

// A label is left out unless its point is this far from every other labelled one, so two never overlap.
const LABEL_ROOM = 160;
// A narrower chart, such as on a phone, has numbers only.
const LABELS_FROM = 560;
const LABEL_CHARS = 18;

/** The few points that get a label of their own: the latest, the one that changed most, then the next latest, each only
 * where there is room. `index` is the point's place among `count` points across `width` pixels. */
export function labelledPeriods(noted: readonly { period: string; index: number; change: number }[], count: number, width: number, most = 3): Set<string> {
  if (width < LABELS_FROM || !noted.length) return new Set();
  const latest = [...noted].sort((a, b) => b.index - a.index);
  const largest = [...noted].sort((a, b) => b.change - a.change)[0]!;
  const chosen: (typeof latest)[number][] = [];
  for (const n of [latest[0]!, largest, ...latest.slice(1)]) {
    if (chosen.length < most && chosen.every((c) => Math.abs(c.index - n.index) * (width / count) >= LABEL_ROOM)) chosen.push(n);
  }
  return new Set(chosen.map((c) => c.period));
}

const short = (words: string) => {
  const line = words.replace(/\s+/g, " ").trim();
  return line.length > LABEL_CHARS ? `${line.slice(0, LABEL_CHARS - 1).trimEnd()}…` : line;
};

/** The marks for the points that have a note, to be placed inside a recharts chart. */
export function noteDots({ notes, points, mode, width, popup, name }: {
  notes: ChartNotes | undefined;
  points: readonly { period: string; value: number }[];
  mode: NoteMode;
  /** The chart's width, which decides whether there is room for labels. */
  width: number;
  popup: NotePopupState;
  /** A period as the chart writes it. */
  name: (period: string) => string;
}) {
  if (!notes || mode === "off") return null;
  const noted = points.flatMap((p, index) => (notes[p.period] ? [{ ...p, index, change: index ? Math.abs(p.value - points[index - 1]!.value) : 0 }] : []));
  const labelled = mode === "chart" ? labelledPeriods(noted, points.length, width) : new Set<string>();
  return noted.map((n, i) => (
    <ReferenceDot
      key={`note-${n.period}`}
      x={n.period}
      y={n.value}
      r={0}
      ifOverflow="visible"
      // Above the line's dots and its active dot, whose large hit circles would otherwise take the pointer.
      zIndex={1300}
      shape={({ cx, cy }: { cx?: number; cy?: number }) =>
        cx === undefined || cy === undefined ? <g /> : (
          <NoteMark cx={cx} cy={cy} period={n.period} name={name(n.period)} popup={popup} number={mode === "chart" ? i + 1 : undefined}
            label={labelled.has(n.period) ? short(notes[n.period]!.note.words) : undefined} anchor={cx > width - LABEL_ROOM / 2 ? "end" : "middle"} />
        )
      }
    />
  ));
}

/** One mark: 44 px to tap, reachable with the keyboard. */
function NoteMark({ cx, cy, period, name, popup, number, label, anchor }: { cx: number; cy: number; period: string; name: string; popup: NotePopupState; number?: number; label?: string; anchor: "middle" | "end" }) {
  const y = Math.max(cy - 16, 9);
  const show = (el: Element, by: Open["by"]) => popup.show({ period, anchor: el, by });
  return (
    <g
      data-note={period}
      role="button"
      tabIndex={0}
      aria-label={`Note on ${name}`}
      aria-haspopup="dialog"
      aria-expanded={popup.open?.period === period}
      className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[var(--ring)] [&:focus-visible>rect]:stroke-[3px]"
      onMouseEnter={(e) => show(e.currentTarget, "hover")}
      onMouseLeave={popup.leave}
      onFocus={(e) => show(e.currentTarget, "focus")}
      onBlur={popup.leave}
      onClick={(e) => { e.stopPropagation(); show(e.currentTarget, "press"); }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        e.stopPropagation();
        show(e.currentTarget, "press");
      }}
    >
      <circle cx={cx} cy={y - 6} r={22} fill="transparent" />
      <rect x={cx - 7} y={y - 7} width={14} height={14} rx={3} fill="var(--foreground)" stroke="var(--card)" strokeWidth={1.5} />
      {number === undefined
        ? <path d={`M${cx - 3.5} ${y - 2}h7M${cx - 3.5} ${y + 2}h4`} stroke="var(--card)" strokeWidth={1.5} />
        : <text x={cx} y={y} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={600} fill="var(--card)">{number}</text>}
      {label && <text data-note-label x={anchor === "end" ? cx + 7 : cx} y={y - 12} textAnchor={anchor} fontSize={11} fill="var(--foreground)">{label}</text>}
    </g>
  );
}

/** The open note: its words, who wrote it and when, and the way to its period, where Threads are shown to those who may read them. */
export function NotePopup({ popup, notes, metric, numberStyle, name }: {
  popup: NotePopupState;
  notes: ChartNotes | undefined;
  metric: NoteNumbers["metric"] & Pick<Metric, "slug">;
  numberStyle: NoteNumbers["numberStyle"];
  name: (period: string) => string;
}) {
  const open = popup.open;
  const found = open ? notes?.[open.period] : undefined;
  return (
    <Popover open={!!found} onOpenChange={(next, details) => { if (!next) popup.close(details.reason === "escape-key"); }}>
      {open && found && (
        <PopoverContent anchor={open.anchor} side="top" sideOffset={6} collisionPadding={8} initialFocus={open.by === "press"} finalFocus={false} onMouseEnter={popup.hold} onMouseLeave={popup.leave} aria-label={`Note on ${name(open.period)}`}>
          <div className="text-xs font-medium">{name(open.period)}</div>
          <div className="max-h-48 overflow-y-auto">
            <ValueNoteText note={found.note} metric={metric} numberStyle={numberStyle} />
          </div>
          <Link href={`${periodRecordUrl(metric.slug, open.period)}#notes`} className="inline-flex items-center self-start text-sm underline max-md:min-h-11 pointer-coarse:min-h-11">
            Open this period{found.more ? `, ${found.more} more ${found.more === 1 ? "note" : "notes"}` : ""}
          </Link>
        </PopoverContent>
      )}
    </Popover>
  );
}
