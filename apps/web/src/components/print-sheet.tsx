"use client";
// What a Dashboard or a Snapshot looks like on paper (GLOSSARY: Dashboard, Snapshot, Widget, Workspace). When the browser
// prints, a sheet is drawn beside the screen: a heading, then the widgets in reading order in rows that fit the paper, each
// drawn again at the sheet's width, so charts are not scaled or cut. Everything else on the page is left off the paper
// (print.css). Nothing here reads anything: the sheet draws only what the screen already has.
import { Fragment, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { ReadOnlyFrame } from "@/components/read-only-frame";
import { SectionBar } from "@/components/section-bar";
import { WidgetNotes } from "@/components/kept-notes";
import { isSection } from "@ziffr/core/section-rules";
import { WidgetsJudgementLine } from "@/components/judgement-line";
import { ThemeScope } from "@/components/theme-scope";
import { RecipeBudgetProvider } from "@/views/recipe-budget";
import { formatDate } from "@ziffr/core/format";
import { isDark } from "@ziffr/core/themes";
import { printRows } from "@/lib/print-rows";
import type { CanvasData, Theme, Widget } from "@ziffr/core/types";

/** Renders `change` to the end before it returns. The chart library hands its drawing on to the next animation frame, which
 * a browser that is printing never gives us: while this renders, frames are run by hand, in turn. */
function drawNow(change: (turn: number) => void) {
  const frame = window.requestAnimationFrame;
  const queue: FrameRequestCallback[] = [];
  window.requestAnimationFrame = (callback) => queue.push(callback);
  try {
    // A chart measures itself after it is first drawn, then draws again: each turn renders what the one before asked for.
    for (let turn = 1; turn <= 8; turn++)
      flushSync(() => {
        change(turn);
        queue.splice(0).forEach((callback) => callback(performance.now()));
      });
  } finally {
    window.requestAnimationFrame = frame;
    queue.forEach((callback) => frame(callback));
  }
}

/** Whether the browser is preparing paper now. Drawn at once (flushSync), as the browser takes the page right after. While it
 * prints, the Appearance is Light: paper is white whatever the screen is. */
function usePrinting(mode: "" | "front") {
  const [printing, setPrinting] = useState(0);
  useEffect(() => {
    const root = document.documentElement;
    let appearance: string | undefined;
    const before = () => {
      if (root.dataset.printing !== undefined) return;
      appearance = root.dataset.appearance;
      root.dataset.printing = mode;
      root.dataset.appearance = "light";
      drawNow(setPrinting);
    };
    const after = () => {
      if (root.dataset.printing === undefined) return;
      delete root.dataset.printing;
      if (appearance === undefined) delete root.dataset.appearance;
      else root.dataset.appearance = appearance;
      setPrinting(0);
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
      after();
    };
  }, [mode]);
  return printing > 0;
}

/** The line or lines at the top of the paper: what it is, whose Workspace and as of when. */
function PrintHeading({ name, workspace, date, intro }: { name: string; workspace: string; date: string; intro?: string }) {
  return (
    <header className="print-heading">
      <h1>{name}</h1>
      <p className="text-sm text-muted-foreground">{[workspace, date].filter(Boolean).join(" · ")}</p>
      {intro && <p className="mt-1 whitespace-pre-line">{intro}</p>}
    </header>
  );
}

/** The sheet itself. `date` is the day of a Dashboard (yyyy-mm-dd) or the words that say a Snapshot's period. */
export function PrintSheet({ name, workspace, date, intro, widgets, data, theme }: { name: string; workspace: string; date: string; intro?: string; widgets: Widget[]; data: CanvasData; theme?: Theme }) {
  if (!usePrinting("")) return null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? formatDate(date) : date;
  return createPortal(
    <div className="print-sheet">
      <PrintHeading name={name} workspace={workspace} date={day} intro={intro} />
      {/* A dark Theme stays on the screen: paper takes the standard light colours. */}
      <ThemeScope theme={theme && !isDark(theme.tokens) ? theme : undefined} scheme="designed">
        <RecipeBudgetProvider data={data}>
          {printRows(widgets).map((block) => (
            <div key={block[0][0].widget.id} className="print-block">
              {block.map((row) => (
                <Fragment key={row[0].widget.id}>
                <div className="print-row">
                  {row.map(({ widget, span, height, grows }) => (
                    <div key={widget.id} className={grows ? "print-card print-grows" : "print-card"} style={{ "--span": span, height } as CSSProperties}>
                      {/* A widget that still loads its code waits in its own card, and takes nothing else off the paper. */}
                      <Suspense>
                        {/* A Section's line is about the cards under it, so it is drawn with all of them. */}
                        {isSection(widget) ? <SectionBar section={widget} widgets={widgets} data={data} /> : <ReadOnlyFrame widget={widget} data={data} className="h-full" />}
                      </Suspense>
                    </div>
                  ))}
                </div>
                {/* A kept copy's notes go under the row of their Widgets, where the cards' fixed height cannot cut them. */}
                {row.map(({ widget }) => isSection(widget) ? null : <WidgetNotes key={widget.id} widget={widget} data={data} all />)}
                </Fragment>
              ))}
            </div>
          ))}
        </RecipeBudgetProvider>
        <WidgetsJudgementLine widgets={widgets} />
      </ThemeScope>
    </div>,
    document.body,
  );
}

/** The Front page is a document already: on paper it keeps its own layout without the app around it, in light colours, under
 * the Workspace and the day. */
export function PrintFront({ workspace = "", date, children }: { workspace?: string; date: string; children: ReactNode }) {
  usePrinting("front");
  return (
    <div data-print-front>
      <p className="hidden text-center text-sm text-muted-foreground print:block">{[workspace, formatDate(date)].filter(Boolean).join(" · ")}</p>
      {children}
    </div>
  );
}

/** What a dashboard's own page prints: its sheet, unless there is no dashboard or it is read as a Front page. */
export function PrintDashboard({ current, front, workspace = "", ...sheet }: { current: { name: string; intro?: string | null } | null | undefined; front: unknown; workspace?: string } & Pick<Parameters<typeof PrintSheet>[0], "date" | "widgets" | "data" | "theme">) {
  return current && !front ? <PrintSheet name={current.name} intro={current.intro ?? ""} workspace={workspace} {...sheet} /> : null;
}
