"use client";

// The "How periods add up" choice of a Metric form (glossary: Metric). Shows the
// average-of-averages warning only while Average is chosen, so it is not noise otherwise.
import { useState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { AVERAGE_OF_AVERAGES } from "@/lib/period-words";

/** The select plus its average-of-averages help, shown only for Average. */
export function AggregationSelect({ id, defaultValue, options, help }: { id?: string; defaultValue: string; options: { value: string; label: string }[]; help: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <>
      <NativeSelect id={id} name="aggregation" value={value} onChange={(e) => setValue(e.target.value)} className="w-full">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </NativeSelect>
      <p className="mt-1 text-xs text-muted-foreground">{help}{value === "average" ? ` ${AVERAGE_OF_AVERAGES}` : ""}</p>
    </>
  );
}
