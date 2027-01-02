"use client";
// The dropped file as a grid a person taps to show where a number is (spec 0147; GLOSSARY: Place in a file). It draws the
// file as it is in the browser: nothing is sent, and what a cell says is shown as text only.
import { useEffect, useRef, useState } from "react";
import type { Book, Cell } from "@ziffr/core/spreadsheet-reading-file";
import type { CellAddress } from "@ziffr/core/spreadsheet-source";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const ROWS = 100;
const COLS = 60;

/** A row and column from 0 as "B7". Written here so that drawing the grid does not load the whole reader. */
function cellName(r: number, c: number): string {
  let letters = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters + (r + 1);
}

/** What a cell shows: dates as dates, percentages as percentages, anything else as it stands. */
function shown(cell: Cell | undefined, date1904: boolean): string {
  if (!cell) return "";
  if (cell.t === "n") {
    const format = (cell.z ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, "");
    if (/[yd]|mmm/i.test(format)) return new Date((cell.n! - 25569 + (date1904 ? 1462 : 0)) * 86_400_000).toISOString().slice(0, 10);
    return format.includes("%") ? `${Number((cell.n! * 100).toFixed(4))}%` : String(Number(cell.n!.toFixed(6)));
  }
  if (cell.t === "b") return cell.n ? "TRUE" : "FALSE";
  return cell.t === "none" ? "" : (cell.s ?? "");
}

/** What to do when the number was not found, or is to be shown again. */
export function ShowPrompt({ name, again }: { name: string; again: boolean }) {
  return (
    <>
      <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{again ? `Show us “${name}” in your file.` : `We couldn't find “${name}” in your file.`}</h2>
      <p className="text-sm"><strong>Click the cell that holds the newest value.</strong> The tabs of your file are under the table.</p>
    </>
  );
}

/** The file as a sheet: its name in a title bar, column letters, the cells as buttons and the tabs under them. `mark` is the cell chosen last. */
export function Grid({ book, mark, onPick, fileName }: { book: Book; mark?: CellAddress; onPick: (at: CellAddress) => void; fileName: string }) {
  const [tab, setTab] = useState(mark?.tab ?? book.sheets[0]?.name ?? "");
  const [from, setFrom] = useState(0);
  const sheet = book.sheets.find((s) => s.name === tab) ?? book.sheets[0];
  const scroller = useRef<HTMLDivElement>(null);
  // On a narrow screen the chosen cell can be off to the side: move the sheet to it, never the page.
  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector('[data-cell][aria-pressed="true"]');
    if (!box || !cell) return;
    const inside = box.getBoundingClientRect();
    const at = cell.getBoundingClientRect();
    if (at.right > inside.right) box.scrollLeft += at.right - inside.right + 8;
    else if (at.left < inside.left) box.scrollLeft -= inside.left - at.left + 8;
  }, [mark?.tab, mark?.cell]);
  if (!sheet) return null;
  const rows = Math.min(sheet.lastRow + 1, from + ROWS);
  const cols = Math.min(sheet.lastCol + 1, COLS);
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-control)] border border-border bg-card">
      <div className="truncate bg-sheet px-3 py-2 text-sm font-semibold text-sheet-ink">{fileName}</div>
      <div ref={scroller} className="max-h-[50vh] max-w-full overflow-auto [&>[data-slot=table-container]]:overflow-visible">
        <Table className="w-auto border-collapse text-sm">
          <TableBody>
            <TableRow>
              <TableHead className="border border-border bg-muted px-2" />
              {Array.from({ length: cols }, (_, c) => <TableHead key={c} scope="col" className="h-8 border border-border bg-muted text-center font-normal text-muted-foreground">{cellName(0, c).slice(0, -1)}</TableHead>)}
            </TableRow>
            {Array.from({ length: Math.max(0, rows - from) }, (_, i) => from + i).map((r) => (
              <TableRow key={r}>
                <TableHead scope="row" className="border border-border bg-muted px-2 font-normal text-muted-foreground">{r + 1}</TableHead>
                {Array.from({ length: cols }, (_, c) => {
                  const cell = sheet.rows.get(r)?.get(c);
                  const address = cellName(r, c);
                  const chosen = mark?.tab === sheet.name && mark.cell === address;
                  return (
                    <TableCell key={c} className="border border-border p-0">
                      <Button type="button" variant="ghost" data-testid="spreadsheet-cell" data-cell={address} aria-label={shown(cell, book.date1904) ? undefined : `Empty cell ${address}`} aria-pressed={chosen} onClick={() => onPick({ tab: sheet.name, cell: address })} className={cn("h-11 w-full min-w-24 max-w-52 justify-start rounded-none px-2 font-normal focus-visible:-outline-offset-2", cell?.t === "n" && "justify-end", cell?.struck && "line-through", chosen && "bg-sheet-mark font-bold outline-3 -outline-offset-3 outline-sheet-edge hover:bg-sheet-mark dark:hover:bg-sheet-mark")}>
                        <span className="truncate">{shown(cell, book.date1904)}</span>
                      </Button>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex gap-1 overflow-x-auto border-t border-border bg-muted px-2">
        {book.sheets.map((s) => (
          <Button key={s.name} type="button" variant="ghost" className={cn("h-11 max-w-52 shrink-0 truncate rounded-none border-t-2 border-transparent px-4", s.name === sheet.name && "border-sheet-edge bg-card font-semibold")} data-testid="spreadsheet-tab" data-tab={s.name} aria-pressed={s.name === sheet.name} onClick={() => { setTab(s.name); setFrom(0); }}>
            {s.name}
          </Button>
        ))}
      </div>
      {(from > 0 || rows <= sheet.lastRow) && (
        <div className="flex flex-wrap gap-2 p-2">
          {from > 0 && <Button type="button" variant="outline" className="h-11" onClick={() => setFrom(Math.max(0, from - ROWS))}>Earlier rows</Button>}
          {rows <= sheet.lastRow && <Button type="button" variant="outline" className="h-11" onClick={() => setFrom(from + ROWS)}>More rows</Button>}
        </div>
      )}
      {sheet.lastCol >= COLS && <p className="p-2 text-sm text-muted-foreground">Only the first {COLS} columns are shown here.</p>}
    </div>
  );
}
