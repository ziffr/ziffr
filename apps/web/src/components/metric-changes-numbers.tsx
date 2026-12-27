"use client";
// The fields of the bulk sheet for a Metric's numbers (GLOSSARY: Metric, Aggregation, Polarity, Target Range, Allowed
// range, Retention, Hide from lists; spec 0138), and the one yes some of them need. A field left alone is not sent, so
// what differs between the Metrics stays as it is. The core checks every Metric again.
import { useEffect, useId, useState } from "react";
import { RetentionCounts } from "@/components/retention-form";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PERIODS_ADD_UP_LABEL } from "@/lib/period-words";
import { POLARITY_LABEL } from "@ziffr/core/format";
import type { BulkPreviewRow, ChangeKindName } from "@ziffr/core/metric-bulk";
import type { NumberStyle } from "@ziffr/core/number-style";
import { readNumber } from "@ziffr/core/numbers";
import { MIN_KEEP_MONTHS } from "@ziffr/core/retention-rules";
import { DELETE_WORD } from "@ziffr/core/retention-words";

type NumberKind = "numbers" | "targets" | "allowed" | "lists" | "retention";
const NUMBER_KINDS: readonly string[] = ["numbers", "targets", "allowed", "lists", "retention"] satisfies NumberKind[];
/** Whether this file draws the fields of a kind. */
export const isNumberKind = (k: ChangeKindName): k is NumberKind => NUMBER_KINDS.includes(k);

/** The sheet's title and the line under it, per kind. */
export const NUMBER_TITLES: Record<NumberKind, string> = { numbers: "Unit and format of", targets: "Target of", allowed: "Allowed range of", lists: "Hide or show", retention: "Retention of" };
/** What each change does, said before the fields. */
export const NUMBER_EXPLAIN: Record<NumberKind, string> = {
  numbers: "What you leave as it is stays as each Metric has it.",
  targets: "An end you leave empty stays as it is.",
  allowed: "Only a Metric's owner sets its Allowed range. An end you leave empty stays as it is.",
  lists: "Hidden Metrics leave lists and pickers. They are still used in calculated Metrics.",
  retention: "How long values are kept, and what then happens to them.",
};

type Describe = { numberStyle: NumberStyle; common: Record<string, string | number | null> };
const FIELD = "min-h-11 w-full text-base sm:min-h-9 sm:text-sm";

const OPTIONS: Record<string, { label: string; options: [string, string][] }> = {
  format: { label: "Format", options: [["number", "Number"], ["currency", "Money"], ["percent", "Percent"]] },
  unitPosition: { label: "Unit stands", options: [["before", "Before the number"], ["after", "After the number"]] },
  decimals: { label: "Decimals", options: ["0", "1", "2", "3", "4", "5", "6"].map((n) => [n, n]) },
  polarity: { label: "Which way is good", options: Object.entries(POLARITY_LABEL) },
  aggregation: { label: PERIODS_ADD_UP_LABEL, options: [["sum", "Sum"], ["average", "Average"], ["last", "Last value"], ["none", "Does not combine"]] },
};

/** A select that starts on "as it is": the value all the Metrics share is named there, or "Mixed". */
function Choice({ name, value, common, onChange }: { name: string; value: string; common: string | number | null | undefined; onChange: (v: string) => void }) {
  const id = useId();
  const { label, options } = OPTIONS[name];
  const shown = common === "mixed" ? "Mixed" : options.find(([v]) => v === String(common))?.[1];
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">{label}</label>
      <NativeSelect id={id} value={value} className={FIELD} onChange={(e) => onChange(e.target.value)}>
        <NativeSelectOption value="">{shown ? `Leave (${shown})` : "Leave as it is"}</NativeSelectOption>
        {options.map(([v, l]) => <NativeSelectOption key={v} value={v}>{l}</NativeSelectOption>)}
      </NativeSelect>
    </div>
  );
}

function Text({ label, value, placeholder, disabled, maxLength, decimal, onChange }: { label: string; value: string; placeholder?: string; disabled?: boolean; maxLength?: number; decimal?: boolean; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">{label}</label>
      <Input id={id} value={value} placeholder={placeholder} disabled={disabled} maxLength={maxLength} inputMode={decimal ? "decimal" : undefined} autoComplete="off" className={FIELD} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-2 sm:min-h-8">
      <NativeCheckbox checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** What the fields say, as the core takes it: null while nothing is set, or a sentence about what does not read. */
function read(kind: NumberKind, v: Record<string, string>, clear: boolean, style: NumberStyle): { input: unknown } | { problem: string } {
  if (kind === "lists") return { input: v.on ? { on: v.on === "hide" } : null };
  if (kind === "retention") {
    if (!v.then) return { input: null };
    if (v.then === "keep") return { input: { setting: null } };
    const keep_months = Number(v.months);
    if (!v.months || !Number.isInteger(keep_months)) return { input: null };
    return { input: { setting: v.then === "delete" ? { keep_months, then: "delete" } : { keep_months, then: "condense", into: v.then } } };
  }
  const patch: Record<string, string | number | null> = {};
  if (kind === "numbers") {
    for (const f of Object.keys(OPTIONS)) if (v[f]) patch[f] = f === "decimals" ? Number(v[f]) : v[f];
    if (clear) patch.unit = "";
    else if (v.unit?.trim()) patch.unit = v.unit.trim();
  } else {
    const ends = kind === "targets" ? ["targetMin", "targetMax"] : ["allowedMin", "allowedMax"];
    for (const f of ends) {
      const s = v[f]?.trim();
      if (clear) patch[f] = null;
      else if (s) {
        const n = readNumber(s, style);
        if (n === null) return { problem: `“${s}” is not a number. Write it like ${style}.` };
        patch[f] = n;
      }
    }
  }
  return { input: Object.keys(patch).length ? { patch } : null };
}

/** The fields of one kind. `onInput` gets what to preview: null while nothing is set. */
export function NumberFields({ kind, selection, onInput }: { kind: NumberKind; selection: unknown; onInput: (input: unknown, problem: string) => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [clear, setClear] = useState(false);
  const d = selection as Describe | null;
  const set = (name: string) => (value: string) => setV((old) => ({ ...old, [name]: value }));
  const read_ = read(kind, v, clear, d?.numberStyle ?? "1,234.5");
  const out = JSON.stringify(read_);
  useEffect(() => {
    const r = JSON.parse(out) as ReturnType<typeof read>;
    if ("problem" in r) onInput(null, r.problem);
    else onInput(r.input, "");
  }, [out, onInput]);
  const common = (f: string) => d?.common?.[f];
  const hint = (f: string) => (common(f) === "mixed" ? "Mixed" : common(f) === null || common(f) === undefined || common(f) === "" ? "Not set" : String(common(f)));

  if (kind === "lists") {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor="bulk-lists" className="text-xs text-muted-foreground">In lists and pickers</label>
        <NativeSelect id="bulk-lists" value={v.on ?? ""} className={FIELD} onChange={(e) => set("on")(e.target.value)}>
          <NativeSelectOption value="">Choose…</NativeSelectOption>
          <NativeSelectOption value="hide">Hide from lists</NativeSelectOption>
          <NativeSelectOption value="show">Show in lists</NativeSelectOption>
        </NativeSelect>
      </div>
    );
  }
  if (kind === "retention") {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="bulk-then" className="text-xs text-muted-foreground">Older values</label>
          <NativeSelect id="bulk-then" value={v.then ?? ""} className={FIELD} onChange={(e) => set("then")(e.target.value)}>
            <NativeSelectOption value="">Choose…</NativeSelectOption>
            <NativeSelectOption value="keep">Keep everything</NativeSelectOption>
            <NativeSelectOption value="week">Condense into weeks</NativeSelectOption>
            <NativeSelectOption value="month">Condense into months</NativeSelectOption>
            <NativeSelectOption value="quarter">Condense into quarters</NativeSelectOption>
            <NativeSelectOption value="year">Condense into years</NativeSelectOption>
            <NativeSelectOption value="delete">Delete</NativeSelectOption>
          </NativeSelect>
        </div>
        {v.then && v.then !== "keep" && <Text label={`Older than how many months (at least ${MIN_KEEP_MONTHS})`} value={v.months ?? ""} decimal maxLength={4} onChange={set("months")} />}
      </div>
    );
  }
  if (kind === "numbers") {
    return (
      <div className="flex flex-col gap-3">
        <Text label="Unit" value={v.unit ?? ""} placeholder={hint("unit")} disabled={clear} maxLength={20} onChange={set("unit")} />
        <Choice name="unitPosition" value={v.unitPosition ?? ""} common={common("unitPosition")} onChange={set("unitPosition")} />
        <Check label="Take the unit off" checked={clear} onChange={setClear} />
        {["format", "decimals", "polarity", "aggregation"].map((f) => <Choice key={f} name={f} value={v[f] ?? ""} common={common(f)} onChange={set(f)} />)}
      </div>
    );
  }
  const [lo, hi, loLabel, hiLabel, off] = kind === "targets" ? ["targetMin", "targetMax", "From", "Up to", "Take the target off"] : ["allowedMin", "allowedMax", "Lowest accepted", "Highest accepted", "Take the limits off"];
  return (
    <div className="grid grid-cols-2 gap-3">
      <Text label={loLabel} value={v[lo] ?? ""} placeholder={hint(lo)} disabled={clear} decimal onChange={set(lo)} />
      <Text label={hiLabel} value={v[hi] ?? ""} placeholder={hint(hi)} disabled={clear} decimal onChange={set(hi)} />
      <div className="col-span-2"><Check label={off} checked={clear} onChange={setClear} /></div>
    </div>
  );
}

/** What Apply sends beside the fields once the person has said yes, and whether they have. */
export function yesFor(input: unknown, rows: BulkPreviewRow[] | null, yes: { ticked: boolean; typed: string }): { ready: boolean; extra: Record<string, unknown> } {
  const asked = rows?.filter((r) => r.outcome === "change" && r.ask) ?? [];
  if (!asked.length) return { ready: true, extra: {} };
  const setting = (input as { setting?: { then?: string } } | null)?.setting;
  const deletes = setting?.then === "delete";
  return {
    ready: deletes ? yes.typed.trim() === DELETE_WORD : yes.ticked,
    extra: setting ? { shown: Object.fromEntries(asked.map((r) => [r.id, r.shown])), typed: deletes ? yes.typed.trim() : "" } : { confirmed: asked.map((r) => r.id) },
  };
}

/** The one yes: it names the Metrics concerned, and for a Retention says what Undo cannot bring back. */
export function AskOnce({ input, rows, yes, onYes }: { input: unknown; rows: BulkPreviewRow[] | null; yes: { ticked: boolean; typed: string }; onYes: (y: { ticked: boolean; typed: string }) => void }) {
  const asked = rows?.filter((r) => r.outcome === "change" && r.ask) ?? [];
  if (!asked.length) return null;
  const setting = (input as { setting?: { then?: string } } | null)?.setting;
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-destructive p-3">
      <p className="font-medium">{setting ? "This removes older values from:" : "These have values, and this changes what they say:"}</p>
      <ul className="list-disc pl-5 [overflow-wrap:anywhere]">
        {asked.map((r) => (
          <li key={r.id}>
            {r.name}
            {r.preview && <RetentionCounts p={r.preview} />}
            {r.preview && r.preview.setting.then === "delete" && (
              <p><a className="inline-flex min-h-11 items-center underline sm:min-h-8" href={`/retention-values?metric=${r.id}&keep=${encodeURIComponent(String(r.preview.setting.keep_months))}&then=delete`} download>Download these values</a></p>
            )}
          </li>
        ))}
      </ul>
      {setting && <p className="text-muted-foreground">It starts after 7 days, and until then Undo cancels it. Once values have been condensed or deleted, Undo cannot bring them back.</p>}
      {setting?.then === "delete" ? <Text label={`Type ${DELETE_WORD} to confirm`} value={yes.typed} maxLength={20} onChange={(typed) => onYes({ ...yes, typed })} />
        : <Check label="Yes, change them" checked={yes.ticked} onChange={(ticked) => onYes({ ...yes, ticked })} />}
    </div>
  );
}
