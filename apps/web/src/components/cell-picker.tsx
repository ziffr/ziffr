// Click numbers in a spreadsheet (spec 0145; GLOSSARY: Metric): a copy of the file is dropped and read in the browser
// only (nothing of it is sent), and each click reports the cell's place to the caller. Reusable: it knows no page.
"use client";

import { useId, useState } from "react";
import { readGrids } from "@/app/paste-values/read-file";
import { Button } from "@/components/ui/button";
import { columnName, inPlace, pickAt, type Grid, type Pick, type Place } from "@/lib/cell-pick";

/** A drop area and the dropped file's cells. `picked` are the places marked; `onPick` gets each click on a number. */
export function CellPicker({ picked, onPick }: { picked: Place[]; onPick: (pick: Pick) => void }) {
  const [grids, setGrids] = useState<Grid[]>([]);
  const [tab, setTab] = useState(0);
  const [file, setFile] = useState("");
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useId();
  const grid = grids[tab];

  const open = async (chosen: File | undefined) => {
    if (!chosen) return;
    const read = await readGrids(chosen);
    if (!read.ok) return setError(read.error);
    setError(null);
    setGrids(read.grids);
    setTab(0);
    setFile(chosen.name);
  };
  const columns = grid ? Math.max(1, ...grid.rows.map((r) => r.length)) : 0;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label
        htmlFor={input}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]); }}
        className={`flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-control)] border border-dashed p-4 text-center text-sm focus-within:ring-2 focus-within:ring-ring ${over ? "bg-muted" : ""}`}
      >
        <span className="font-medium break-all">{file || "Drop a copy of your file here, or choose it"}</span>
        <span className="text-muted-foreground">{file ? "Choose another file" : "It stays on your computer."}</span>
        <input id={input} type="file" accept=".xlsx,.xlsm,.xls,.ods" className="sr-only" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {grids.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Tabs of your file">
          {grids.map((g, i) => (
            <Button key={g.name} type="button" variant={i === tab ? "default" : "outline"} aria-pressed={i === tab} className="max-sm:min-h-11" onClick={() => setTab(i)}>{g.name}</Button>
          ))}
        </div>
      )}
      {grid && (
        <>
          <p className="text-sm text-muted-foreground">Click each number you want.</p>
          {/* Only this box scrolls sideways, never the page. A plain table and buttons: a cell is its box, edge to edge. */}
          <div className="max-h-96 max-w-full overflow-auto rounded-[var(--radius-control)] border" tabIndex={0} role="region" aria-label={`Cells of ${grid.name}`}>
            <table className="border-collapse text-sm">
              <thead className="sticky top-0 bg-muted">
                <tr>
                  <th className="border px-2"><span className="sr-only">Row</span></th>
                  {Array.from({ length: columns }, (_, c) => <th key={c} scope="col" className="border px-2 py-1 text-xs font-medium text-muted-foreground">{columnName(c)}</th>)}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((row, r) => (
                  <tr key={r}>
                    <th scope="row" className="border bg-muted px-2 text-xs font-medium text-muted-foreground">{r + 1}</th>
                    {Array.from({ length: columns }, (_, c) => {
                      const cell = row[c];
                      const marked = picked.some((p) => inPlace(grid, p, r, c));
                      const box = `block h-11 w-full min-w-24 max-w-48 truncate px-2 sm:h-8 ${marked ? "bg-primary/10 ring-2 ring-inset ring-primary" : ""}`;
                      return (
                        <td key={c} className="border p-0">
                          {cell?.kind === "number" ? (
                            <button type="button" aria-pressed={marked} aria-label={`${columnName(c)}${r + 1}: ${cell.text}`} className={`${box} text-right tabular-nums hover:bg-muted`} onClick={() => { const p = pickAt(grid, r, c); if (p) onPick(p); }}>{cell.text}</button>
                          ) : (
                            <span className={`${box} content-center`}>{cell?.text}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
