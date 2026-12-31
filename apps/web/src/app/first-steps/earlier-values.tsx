// "Add earlier months" under the previews of the first Dashboard (spec 0151; GLOSSARY: First Steps, Submission, Import): a
// few past values typed or pasted, so the Widgets draw the person's own history. The core checks and records them.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { addEarlier } from "./dashboard-actions";
import { pastedValues } from "./previews";

/** A period that can still take a value. */
export type EarlierPeriod = { start: string; label: string };

/** The button, and the fields it opens. `periods` is oldest first; `word` is "months", "weeks" and so on. */
export function EarlierValues({ workspaceId, metricId, periods, word }: { workspaceId: string; metricId: number; periods: EarlierPeriod[]; word: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function paste(from: number, text: string) {
    const cells = pastedValues(text);
    if (cells.length < 2) return false;
    setValues((v) => ({ ...v, ...Object.fromEntries(periods.slice(from).flatMap((p, i) => (i < cells.length ? [[p.start, cells[i]!]] : []))) }));
    return true;
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const r = await addEarlier(workspaceId, metricId, periods.map((p) => ({ period: p.start, value: values[p.start] ?? "" })));
      if (isActionError(r)) setError(r.error);
      else {
        setValues({});
        if (r.recorded) setSaid(r.recorded === 1 ? "1 value added." : `${r.recorded} values added.`);
        if (r.refused.length) setError(r.refused.map((x) => `${x.period}: ${x.detail}`).join(" "));
        else setOpen(false);
        // The previews are read again, with the new numbers.
        router.refresh();
      }
    } catch {
      setError(UNEXPECTED);
    }
    setBusy(false);
  }

  return (
    <div className="mt-3">
      <p role="status" className="mb-2 text-sm empty:mb-0">{said}</p>
      {!open ? (
        periods.length > 0 && <Button type="button" variant="outline" className="h-11 w-full md:h-10" onClick={() => setOpen(true)}>Add earlier {word}</Button>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="rounded-[var(--radius-card)] border border-border p-3">
          <p className="mb-3 text-sm text-muted-foreground">Type the values you know, or paste a column from a spreadsheet into the first field. Leave the others empty.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {periods.map((p, i) => (
              <div key={p.start}>
                <label htmlFor={`fs-earlier-${p.start}`} className="mb-1.5 block text-sm font-medium">{p.label}</label>
                <Input
                  id={`fs-earlier-${p.start}`} inputMode="decimal" maxLength={40} className="h-11 text-base md:h-9 md:text-sm" value={values[p.start] ?? ""}
                  onChange={(e) => setValues({ ...values, [p.start]: e.target.value })}
                  onPaste={(e) => { if (paste(i, e.clipboardData.getData("text"))) e.preventDefault(); }}
                />
              </div>
            ))}
          </div>
          <Button type="submit" className="mt-3 h-11 w-full md:h-10" disabled={busy || !periods.some((p) => values[p.start]?.trim())}>{busy ? "Saving…" : "Save these values"}</Button>
        </form>
      )}
      <p role="alert" className="mt-2 text-sm text-destructive empty:mt-0">{error}</p>
    </div>
  );
}
