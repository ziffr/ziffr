"use client";
// The Calculated page (GLOSSARY: Derived Metric, Total): one choice, two forms. The choice sits in the same row as Create metric
// and Cancel, so the page has one row of four buttons and one column. Both forms stay mounted, so what was typed survives a switch.
import { createContext, useContext, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Way = "formula" | "total";
const WayContext = createContext<{ way: Way; setWay: (w: Way) => void } | null>(null);

/** Shows the form of the chosen way and hides the other; `formula` and `total` are the two forms, each drawing a `WayChoice`. */
export function CalculatedTabs({ initial, formula, total }: { initial: Way; formula: React.ReactNode; total: React.ReactNode }) {
  const [way, setWay] = useState<Way>(initial);
  return (
    <WayContext.Provider value={{ way, setWay }}>
      <div hidden={way !== "formula"}>{formula}</div>
      <div hidden={way !== "total"}>{total}</div>
    </WayContext.Provider>
  );
}

/** The choice between the two ways, drawn first in each form's button row; nothing outside the Calculated page. */
export function WayChoice() {
  const ctx = useContext(WayContext);
  if (!ctx) return null;
  return (
    <ToggleGroup aria-label="How it is calculated" value={[ctx.way]} onValueChange={(v) => { if (v[0]) ctx.setWay(v[0] as Way); }} variant="outline" spacing={0}>
      <ToggleGroupItem value="formula" className="max-sm:min-h-11">Formula</ToggleGroupItem>
      <ToggleGroupItem value="total" className="max-sm:min-h-11">Total</ToggleGroupItem>
    </ToggleGroup>
  );
}
