"use client";
// The Metric picker of the Paste values page (GLOSSARY: Metric, Submitter): a searchable choice of the Metric a
// two-column paste is for. It lists the Metrics the person may paste into; when the typed text matches a Metric they
// see but cannot paste into, one sentence says why (asked of the core, which names only Metrics they may see).
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isActionError } from "@/lib/action-error";
import type { PasteReason } from "@ziffr/core/paste-values";
import { pasteReasonsFor } from "@/app/paste-actions";
import { cn } from "@/lib/utils";

/** A Metric the person submits for. */
export type PickerMetric = { id: number; name: string };

const NONE = "no Metric (name it in the cells)";

/** cmdk's own match is loose ("re" matches most names); this one keeps the list short: the typed text starts the name or one of its words. */
function startsAWord(value: string, search: string): number {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const v = value.toLowerCase();
  return v.startsWith(q) || v.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q)) ? 1 : 0;
}

/** The picker: a button showing the choice that opens a search field over the Metrics. */
export function MetricPicker({ metrics, value, onChange }: { metrics: PickerMetric[]; value: number | null; onChange: (id: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [reasons, setReasons] = useState<PasteReason[]>([]);
  const chosen = metrics.find((m) => m.id === value);

  // Asked a moment after the typing stops; an answer for older text is dropped.
  useEffect(() => {
    const q = query.trim();
    if (!open || !q) { setReasons([]); return; }
    let stale = false;
    const t = setTimeout(async () => {
      const r = await pasteReasonsFor(q);
      if (!stale) setReasons(isActionError(r) ? [] : r);
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [query, open]);

  const pick = (id: number | null) => { onChange(id); setOpen(false); setQuery(""); };

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery(""); }}>
      <PopoverTrigger
        render={<Button variant="outline" role="combobox" aria-expanded={open} className="w-full min-w-0 justify-between max-sm:min-h-11 sm:w-auto sm:max-w-xs" />}
      >
        <span className="truncate">{chosen?.name ?? NONE}</span>
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[calc(100vw-1rem)] gap-0 p-0 sm:w-96">
        <Command filter={startsAWord}>
          <CommandInput placeholder="Search your Metrics" value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>No Metric you can paste into matches.</CommandEmpty>
            <CommandItem value={NONE} onSelect={() => pick(null)}>
              <Check className={cn("size-4 shrink-0", value === null ? "opacity-100" : "opacity-0")} aria-hidden />
              {NONE}
            </CommandItem>
            {metrics.map((m) => (
              <CommandItem key={m.id} value={m.name} onSelect={() => pick(m.id)}>
                <Check className={cn("size-4 shrink-0", value === m.id ? "opacity-100" : "opacity-0")} aria-hidden />
                <span className="min-w-0 break-words">{m.name}</span>
              </CommandItem>
            ))}
          </CommandList>
          {reasons.length > 0 && (
            <ul className="space-y-2 border-t p-2.5 text-sm text-muted-foreground" aria-label="Metrics you cannot paste into">
              {reasons.map((r) => (
                <li key={r.id} className="break-words">
                  {r.text}
                  {r.kind === "not_sender" && r.mayEdit && <> <Link href={`/metrics/${r.slug}?tab=settings`} className="inline-flex min-h-11 items-center underline sm:min-h-0">Open its settings</Link></>}
                </li>
              ))}
            </ul>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
