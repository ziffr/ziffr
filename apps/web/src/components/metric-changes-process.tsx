"use client";
// The fields of the process changes in the bulk sheet (spec 0138; GLOSSARY: Workflow, Period, Submission Rule, Value Note,
// Forecast). Each field starts at "Leave as it is", showing Mixed where the ticked Metrics differ, and only what the person
// sets is sent. The core decides who may change what and gives the reasons.
import { useEffect, useState, type ReactNode } from "react";
import { describeTicked } from "@/app/metrics/bulk-actions";
import { PeriodOptions } from "@/components/period-options";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { FOLDING_NOTE, PERIOD_VALUE_HELP, PERIOD_VALUE_LABEL } from "@/lib/period-words";
import { ASK_NOTE, ASK_NOTE_HINT, ASK_NOTE_LABEL, ASK_NOTE_SETTING, type AskNote } from "@ziffr/core/ask-note";
import { RULE_LABEL } from "@ziffr/core/format";
import { PERIOD_CHOICES } from "@ziffr/core/metric-choices";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import type { Period, PeriodChoice } from "@ziffr/core/types";

/** What each process change is called and says above its fields. */
export const PROCESS_TEXT = {
  workflow: { title: "Workflow of", explain: "Give these Metrics one Workflow, or take theirs off. Nothing is sent about each Metric." },
  period: { title: "Period of", explain: "How often these Metrics have a value. Fixed once a Metric has values, or targets or planned values by period." },
  collecting: { title: "Collecting for", explain: "How these Metrics take values. A field you leave as it is stays different where it differs." },
} as const;

/** A kind of change whose fields are drawn here. */
export type ProcessKind = keyof typeof PROCESS_TEXT;

/** True for the kinds of this file. */
export const isProcessKind = (kind: string): kind is ProcessKind => kind in PROCESS_TEXT;

type Info = {
  workflows?: { id: number; name: string }[];
  now?: number | null | "mixed";
  period?: Period | "mixed";
  submissionRule?: PeriodChoice | "mixed";
  askNote?: AskNote | "mixed";
  acceptsFuture?: boolean | "mixed";
};

// What a rule is called inside the closed field, where the whole RULE_LABEL does not fit a phone.
const RULE_SHORT: Record<PeriodChoice, string> = { reject: "First", overwrite: "Last", add: "Sum", average: "Average", min: "Min", max: "Max", keep_both: "Keep all" };

/** One labelled choice whose first option leaves the field alone. */
function Choice({ id, label, now, value, onChange, hint, children }: { id: string; label: string; now?: string; value: string; onChange: (v: string) => void; hint?: string; children: ReactNode }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={hint ? `${id}-hint` : undefined} className="mt-1 w-full [&_select]:min-h-11 [&_select]:text-base sm:[&_select]:min-h-9 sm:[&_select]:text-sm">
        <option value="">{now ? `Leave as it is (${now})` : "Leave as it is"}</option>
        {children}
      </NativeSelect>
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** The fields of one process change; `onInput` gets the change to preview, or null while nothing is set. */
export function ProcessFields({ kind, ids, onInput, onError }: { kind: ProcessKind; ids: number[]; onInput: (input: object | null) => void; onError: (message: string) => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [set, setSet] = useState<Record<string, string>>({});

  useEffect(() => {
    let stale = false;
    void describeTicked(kind, ids).then((r) => {
      if (stale) return;
      if (r && typeof r === "object" && "error" in r) onError((r as { error: string }).error);
      else setInfo(r as Info);
    });
    return () => { stale = true; };
  }, [kind, ids, onError]);

  const change = (key: string, value: string) => {
    const next = { ...set, [key]: value };
    setSet(next);
    const given = Object.entries(next).filter(([, v]) => v !== "");
    if (!given.length) return onInput(null);
    onInput(Object.fromEntries(given.map(([k, v]) => [k, k === "workflowId" ? (v === "none" ? null : Number(v)) : k === "acceptsFuture" ? v === "yes" : v])));
  };
  const shown = <T,>(v: T | "mixed" | undefined, words: (v: T) => string | undefined) => (v === undefined ? undefined : v === "mixed" ? "Mixed" : words(v as T));

  if (!info) return <p className="text-muted-foreground">Looking…</p>;
  if (kind === "workflow") {
    const chosen = set.workflowId ?? "";
    // Some ticked Metric follows a Workflow that would end for it.
    const leaves = chosen !== "" && info.now !== null && String(info.now) !== chosen;
    return (
      <>
        <Choice id="bulk-workflow" label="Workflow" value={chosen} onChange={(v) => change("workflowId", v)} now={shown(info.now, (id) => (id === null ? "No Workflow" : info.workflows?.find((w) => w.id === id)?.name))}>
          <option value="none">No Workflow</option>
          {info.workflows?.map((w) => <option key={w.id} value={String(w.id)}>{w.name}</option>)}
        </Choice>
        {leaves && (
          <p className="text-sm text-muted-foreground">
            {chosen === "none"
              ? "Running totals that wait for their Due Date are published as they stand, and periods waiting for their Lock are not locked. Undo puts the Workflow back, not these."
              : "Periods waiting for their Lock under the old Workflow are not locked. Undo puts the old Workflow back, not that wait."}
          </p>
        )}
      </>
    );
  }
  if (kind === "period") {
    return (
      <Choice id="bulk-period" label="Period" value={set.period ?? ""} onChange={(v) => change("period", v)} now={shown(info.period, (p) => PERIOD_LABEL[p])}>
        <PeriodOptions />
      </Choice>
    );
  }
  return (
    <>
      <Choice id="bulk-rule" label={PERIOD_VALUE_LABEL} hint={`${PERIOD_VALUE_HELP} ${FOLDING_NOTE}`} value={set.submissionRule ?? ""} onChange={(v) => change("submissionRule", v)} now={shown(info.submissionRule, (r) => RULE_SHORT[r])}>
        {PERIOD_CHOICES.map((r) => <option key={r} value={r}>{RULE_LABEL[r]}</option>)}
      </Choice>
      <Choice id="bulk-ask-note" label={ASK_NOTE_SETTING} hint={ASK_NOTE_HINT} value={set.askNote ?? ""} onChange={(v) => change("askNote", v)} now={shown(info.askNote, (a) => ASK_NOTE_LABEL[a])}>
        {ASK_NOTE.map((a) => <option key={a} value={a}>{ASK_NOTE_LABEL[a]}</option>)}
      </Choice>
      <Choice id="bulk-future" label="Accepts forecasts for future periods" hint="A value can be given up to 8 periods ahead. It is marked as a forecast until an actual value replaces it." value={set.acceptsFuture ?? ""} onChange={(v) => change("acceptsFuture", v)} now={shown(info.acceptsFuture, (b) => (b ? "Yes" : "No"))}>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </Choice>
    </>
  );
}
