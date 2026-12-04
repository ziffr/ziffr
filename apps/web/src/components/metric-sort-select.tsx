"use client";
// The Sort control of the Metrics list (GLOSSARY: Metric): one native choice, 44 px to tap and 16 px in size so a phone does not zoom.
// The choices come with their addresses from the page, which already checked them; this only goes to the one picked.
import { useRouter } from "next/navigation";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

/** The Sort choice: `options` carry the address of each order, `value` is the current one. */
export function MetricSortSelect({ options, value }: { options: { key: string; label: string; href: string }[]; value: string }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      Sort
      <NativeSelect
        aria-label="Sort"
        className="max-sm:[&_select]:h-11"
        value={value}
        onChange={(e) => { const o = options.find((x) => x.key === e.target.value); if (o) router.push(o.href); }}
      >
        {options.map((o) => <NativeSelectOption key={o.key} value={o.key}>{o.label}</NativeSelectOption>)}
      </NativeSelect>
    </label>
  );
}
