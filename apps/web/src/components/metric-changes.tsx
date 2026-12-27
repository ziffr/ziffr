"use client";
// The sheet that changes many ticked Metrics at once, and the message with Undo and Redo after it (spec 0138; GLOSSARY:
// Metric, Tag, Archived Metric). One step of Undo: the next batch, leaving the Metrics list or a reload ends it. The core
// decides who may change what; names shown here are only those it sent back.
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { AskOnce, isNumberKind, NUMBER_EXPLAIN, NUMBER_TITLES, NumberFields, yesFor } from "@/components/metric-changes-numbers";
import { isProcessKind, PROCESS_TEXT, ProcessFields } from "@/components/metric-changes-process";
import { applyTicked, describeTicked, previewTicked, replayBatch } from "@/app/metrics/bulk-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PeopleConfirm, PeopleFields, PEOPLE_EXPLAIN, peopleTitle, usePeopleChange, type PeopleKind } from "@/components/metric-changes-people";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { BulkPreviewRow, BulkResult, ChangeKindName } from "@ziffr/core/metric-bulk";

const OPEN = "metrics-change";
type Opened = { kind: ChangeKindName; ids: number[] };
type Selection = { on: { name: string; count: number }[]; all: string[] };

/** Opens the sheet for the ticked Metrics. */
export function openMetricChange(kind: ChangeKindName, ids: number[]) {
  window.dispatchEvent(new CustomEvent<Opened>(OPEN, { detail: { kind, ids } }));
}

const many = (n: number) => `${n} ${n === 1 ? "Metric" : "Metrics"}`;
const isPeople = (kind: ChangeKindName): kind is PeopleKind => Object.hasOwn(PEOPLE_EXPLAIN, kind);
const title = ({ kind, ids }: Opened) =>
  isPeople(kind) ? peopleTitle(kind, many(ids.length)) : isNumberKind(kind) ? `${NUMBER_TITLES[kind]} ${many(ids.length)}` : isProcessKind(kind) ? `${PROCESS_TEXT[kind].title} ${many(ids.length)}` : kind === "tags" ? `Tags of ${many(ids.length)}` : `${kind === "archive" ? "Archive" : "Restore"} ${many(ids.length)}`;
const EXPLAIN: Record<ChangeKindName, string> = {
  tags: "Add Tags to what these Metrics carry, or take some off. Other Tags stay.",
  archive: "Archived Metrics leave the list and nobody is asked for them. Their values are kept.",
  restore: "They come back to the list, with their values.",
  ...NUMBER_EXPLAIN,
  ...PEOPLE_EXPLAIN,
  workflow: PROCESS_TEXT.workflow.explain,
  period: PROCESS_TEXT.period.explain,
  collecting: PROCESS_TEXT.collecting.explain,
};

/** The message after a batch: what it did, and the one step still open. */
type Done = { batch: number | null; next: "undo" | "redo" | null; text: string; skipped: BulkResult["skipped"]; note?: string };

function report(r: BulkResult, did: "apply" | "undo" | "redo"): Done {
  const verb = did === "apply" ? "changed" : did === "undo" ? "put back" : "changed again";
  const text = `${many(r.changed)} ${verb}${r.already ? `, ${r.already} already had it` : ""}${r.skipped.length ? `, ${r.skipped.length} skipped` : ""}${r.notes?.length ? `, ${r.notes.length} to set again` : ""}`;
  return { batch: r.batch, note: r.note, next: r.batch === null ? null : did === "undo" ? "redo" : did === "apply" ? "undo" : null, text, skipped: [...r.skipped, ...(r.notes ?? [])] };
}

/** True where ⌘Z belongs to the text being typed, or to an open dialog. */
function typing(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el?.closest) return false;
  if (el.closest("[role=dialog], textarea, select, [contenteditable=true]")) return true;
  return el instanceof HTMLInputElement && !["checkbox", "radio", "button"].includes(el.type);
}

/** Mounted once on the Metrics list, also when the list is empty, so the message outlives the rows. `onApplied` clears
 * the ticks. */
export function MetricChanges() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [showSkipped, setShowSkipped] = useState(false);
  const [pending, start] = useTransition();
  const busy = useRef(false);

  useEffect(() => {
    const open = (e: Event) => setOpened((e as CustomEvent<Opened>).detail);
    window.addEventListener(OPEN, open);
    return () => window.removeEventListener(OPEN, open);
  }, []);

  const replay = useCallback((direction: "undo" | "redo", batch: number) => {
    if (busy.current) return;
    busy.current = true;
    start(async () => {
      try {
        const r = await replayBatch(direction, batch);
        setShowSkipped(false);
        setDone("error" in r ? { batch: null, next: null, text: r.error, skipped: [] } : report({ ...r, batch: r.batch ?? null }, direction));
      } catch {
        setDone({ batch: null, next: null, text: "That did not work. Reload the page and look at your Metrics.", skipped: [] });
      } finally {
        busy.current = false;
      }
    });
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!done?.next || done.batch === null || !(e.metaKey || e.ctrlKey) || e.altKey || typing(e.target)) return;
      const k = e.key.toLowerCase();
      const wants = k === "z" ? (e.shiftKey ? "redo" : "undo") : k === "y" && e.ctrlKey && !e.shiftKey ? "redo" : null;
      if (wants !== done.next) return;
      e.preventDefault();
      replay(wants, done.batch);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [done, replay]);

  return (
    <>
      <Sheet open={opened !== null} onOpenChange={(o) => { if (!o) setOpened(null); }}>
        <SheetContent side="right">
          {opened && <ChangeForm key={`${opened.kind}:${opened.ids.join(",")}`} opened={opened} onCancel={() => setOpened(null)} onDone={(r) => {
            setOpened(null);
            setShowSkipped(false);
            setDone(report(r, "apply"));
            // Ticks are the list's own: untick as a person does.
            const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="metric"]'));
            boxes.forEach((b) => { b.checked = false; });
            boxes[0]?.dispatchEvent(new Event("change", { bubbles: true }));
          }} />}
        </SheetContent>
      </Sheet>
      {done && (
        <div role="status" className="fixed z-40 flex flex-col gap-2 rounded-[var(--radius-card)] bg-foreground p-3 text-sm text-background shadow-lg max-md:inset-x-3 max-md:top-[calc(env(safe-area-inset-top)+4rem)] md:right-6 md:bottom-6 md:max-w-md">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="mr-auto min-w-0">{done.note ? `${done.text}. ${done.note}` : done.text}</span>
            {done.skipped.length > 0 && <Button type="button" variant="ghost" className="min-h-11 underline sm:min-h-9" aria-expanded={showSkipped} onClick={() => setShowSkipped(!showSkipped)}>See which</Button>}
            {done.next && done.batch !== null && (
              <Button type="button" variant="secondary" className="min-h-11 sm:min-h-9" disabled={pending} onClick={() => replay(done.next!, done.batch!)}>
                {done.next === "undo" ? "Undo" : "Redo"}
              </Button>
            )}
            <Button type="button" variant="ghost" size="icon" className="size-11 sm:size-9" aria-label="Close" onClick={() => setDone(null)}><X aria-hidden /></Button>
          </div>
          {showSkipped && (
            <ul className="max-h-48 overflow-y-auto">
              {done.skipped.map((s) => <li key={s.id} className="[overflow-wrap:anywhere]">{s.name ?? "A Metric you may not see"}: {s.reason}</li>)}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

/** The fields of one kind of change, "What happens", and Apply. */
function ChangeForm({ opened, onCancel, onDone }: { opened: Opened; onCancel: () => void; onDone: (r: BulkResult) => void }) {
  const { kind, ids } = opened;
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [names, setNames] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [rows, setRows] = useState<BulkPreviewRow[] | null>(null);
  const [error, setError] = useState("");
  const [applying, start] = useTransition();
  const tags = kind === "tags";
  const numbers = isNumberKind(kind);
  const [set, setSet] = useState<{ input: unknown; problem: string }>({ input: null, problem: "" });
  const [yes, setYes] = useState({ ticked: false, typed: "" });
  // New fields need a new yes.
  const onInput = useCallback((value: unknown, problem: string) => { setSet({ input: value, problem }); setYes({ ticked: false, typed: "" }); }, []);
  const people = usePeopleChange(isPeople(kind) ? kind : null, ids);
  const [process, setProcess] = useState<object | null>(null);
  const input = tags ? { mode, names } : numbers ? set.input : isProcessKind(kind) ? process : people.input;
  const ready = tags ? names.length > 0 : numbers ? set.input !== null : isProcessKind(kind) ? process !== null : isPeople(kind) ? people.ready : true;

  useEffect(() => {
    if (!tags && !numbers) return;
    let stale = false;
    void describeTicked(kind, ids).then((r) => {
      if (stale) return;
      if (r && typeof r === "object" && "error" in r) setError((r as { error: string }).error);
      else setSelection(r as Selection);
    });
    return () => { stale = true; };
  }, [kind, ids, tags, numbers]);

  // "What happens" follows the fields; a late answer to older fields is dropped.
  const wanted = JSON.stringify(input);
  useEffect(() => {
    if (!ready) return;
    let stale = false;
    void previewTicked(kind, ids, JSON.parse(wanted)).then((r) => {
      if (stale) return;
      if ("error" in r) { setError(r.error); setRows(null); }
      else { setError(""); setRows(r); }
    });
    return () => { stale = true; };
  }, [kind, ids, wanted, ready]);

  const shown = ready ? rows : null;
  const said = yesFor(input, shown, yes);
  const change = shown?.filter((r) => r.outcome === "change").length ?? 0;
  const already = shown?.filter((r) => r.outcome === "already").length ?? 0;
  const cannot = shown?.flatMap((r) => (r.outcome === "cannot" ? [r] : [])) ?? [];
  const has = (n: string) => names.some((x) => x.toLowerCase() === n.toLowerCase());
  const add = (n: string) => { if (n.trim() && !has(n.trim())) setNames([...names, n.trim()]); setTyped(""); };

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        try {
          const r = await applyTicked(kind, ids, input && { ...(input as object), ...said.extra });
          if ("error" in r) setError(r.error);
          else onDone(r);
        } catch {
          setError("That did not work. Reload the page and look at your Metrics.");
        }
      });
    }}>
      <SheetHeader>
        <SheetTitle>{title(opened)}</SheetTitle>
        <SheetDescription>{EXPLAIN[kind]}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <PeopleFields change={people} total={ids.length} onPick={() => setRows(null)} />
        {numbers && <NumberFields kind={kind} selection={selection} onInput={onInput} />}
        {isProcessKind(kind) && <ProcessFields kind={kind} ids={ids} onError={setError} onInput={(v) => { setProcess(v); setRows(null); }} />}
        {tags && (
          <>
            <fieldset className="flex gap-2">
              <legend className="sr-only">Add or remove</legend>
              {(["add", "remove"] as const).map((m) => (
                <Button key={m} type="button" variant={mode === m ? "default" : "outline"} aria-pressed={mode === m} className="min-h-11 flex-1 sm:min-h-9" onClick={() => { setMode(m); setNames([]); setRows(null); }}>
                  {m === "add" ? "Add" : "Remove"}
                </Button>
              ))}
            </fieldset>
            {selection && selection.on.length > 0 && (
              <div>
                <p className="mb-1 text-xs text-muted-foreground">{mode === "add" ? "On them now" : "Pick the Tags to take off"}</p>
                <ul className="flex flex-wrap gap-2">
                  {selection.on.map((t) => (
                    <li key={t.name}>
                      {mode === "remove" ? (
                        <Button type="button" variant={has(t.name) ? "default" : "outline"} aria-pressed={has(t.name)} className="min-h-11 sm:min-h-8" onClick={() => setNames(has(t.name) ? names.filter((n) => n !== t.name) : [...names, t.name])}>
                          {t.name} · {t.count} of {ids.length}
                        </Button>
                      ) : (
                        <span className="rounded-full border border-border px-3 py-1">{t.name} · {t.count} of {ids.length}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {mode === "remove" && selection?.on.length === 0 && <p className="text-muted-foreground">None of them has a Tag.</p>}
            {mode === "add" && (
              <div className="flex flex-col gap-2">
                <label className="text-xs text-muted-foreground" htmlFor="bulk-tag">Tag to add</label>
                <div className="flex gap-2">
                  <Input id="bulk-tag" list="bulk-tags" autoComplete="off" value={typed} maxLength={60} className="min-h-11 text-base sm:min-h-9 sm:text-sm" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(typed); } }} />
                  <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={!typed.trim()} onClick={() => add(typed)}>Add</Button>
                </div>
                <datalist id="bulk-tags">{selection?.all.map((n) => <option key={n} value={n} />)}</datalist>
                <ul className="flex flex-wrap gap-2">
                  {names.map((n) => (
                    <li key={n}>
                      <Button type="button" variant="secondary" className="min-h-11 sm:min-h-8" aria-label={`Do not add ${n}`} onClick={() => setNames(names.filter((x) => x !== n))}>{n} <X aria-hidden /></Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        <div aria-live="polite" className="rounded-[var(--radius-card)] border border-border p-3">
          <p className="font-medium">What happens</p>
          {!shown ? <p className="text-muted-foreground">{ready ? "Looking…" : numbers ? set.problem || "Set what to change." : !tags ? (isPeople(kind) ? "Pick who." : "Set a field to change.") : mode === "add" ? "Name a Tag to add." : "Pick a Tag to take off."}</p> : (
            <>
              <p className="font-semibold">{change} will change</p>
              {already > 0 && <p className="text-muted-foreground">{already} already {already === 1 ? "has" : "have"} it</p>}
              {shown.some((r) => r.note) && (
                <ul className="list-disc pl-5 text-muted-foreground">
                  {shown.filter((r) => r.note).map((r) => <li key={r.id} className="[overflow-wrap:anywhere]">{r.name}: {r.note}</li>)}
                </ul>
              )}
              {cannot.length > 0 && (
                <>
                  <p className="text-[var(--warning-foreground,inherit)]">{cannot.length} cannot:</p>
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {cannot.map((r) => <li key={r.id} className="[overflow-wrap:anywhere]">{r.name ?? "A Metric you may not see"}: {r.reason}</li>)}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
        <PeopleConfirm change={people} rows={shown} />
        <AskOnce input={input} rows={shown} yes={yes} onYes={setYes} />
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {people.error && <p role="alert" className="text-destructive">{people.error}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button type="button" variant="outline" className="min-h-11 max-sm:hidden sm:min-h-9" onClick={onCancel}>Cancel</Button>
        <Button type="submit" className="min-h-11 max-sm:w-full sm:min-h-9" disabled={applying || !change || !ready || !said.ready}>{applying ? "Changing…" : `Apply to ${many(change)}`}</Button>
      </div>
    </form>
  );
}
