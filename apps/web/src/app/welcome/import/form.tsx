"use client";
// The file picker of New Workspace > From a Workspace Export (spec 0040 ticket 9, spec 0111 ticket 4): the file is sent
// once to be checked, which writes nothing and answers with a report (counts, sums, the Contacts' list, what is left
// out and why); the person reads it and confirms, and the same file is sent again with the report's confirmation to be
// imported. Between the two the person chooses, by name, what of the file comes in (Dashboards, Decks, Workflows, Metrics, Themes,
// people): the choice is sent as a header, the file is checked again with it, and the report that comes back names what was left out and why.
// Then the job is followed on its progress page.
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { UNEXPECTED } from "@/lib/action-error";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { ItemChooser, itemKey, type ChooserItem, type ChooserSection } from "@/components/item-chooser";
import { encodeOrdinals, type ImportContents, type ImportKind, type LeftOutRecord } from "@ziffr/core/workspace-import-selection";

type Report = {
  version: number; workspaceName: string; counts: Record<string, number>; valuesTotal: { count: number; sum: number };
  contacts: { name: string; email: string | null }[]; contactsListed: boolean; leftOut: { kind: string; count: number; why: string }[];
  invitations: number; mustConfirm: boolean; confirmation: string;
  contents: ImportContents; selected?: { chosen: Record<ImportKind, number>; leftOut: LeftOutRecord[] };
};

// What the file holds, in the order it is shown; the kind in the chooser is the singular, the one in a selection the plural.
const SECTIONS: (ChooserSection & { plural: ImportKind })[] = [
  { kind: "dashboard", plural: "dashboards", title: "Dashboards", one: "dashboard", open: true },
  { kind: "deck", plural: "decks", title: "Decks", one: "deck", open: true },
  { kind: "workflow", plural: "workflows", title: "Workflows", one: "Workflow", open: true },
  { kind: "metric", plural: "metrics", title: "Metrics", one: "Metric" },
  { kind: "theme", plural: "themes", title: "Themes", one: "Theme" },
  { kind: "person", plural: "people", title: "People (held as invitations)", one: "person" },
];
// A ticked dashboard, deck or Workflow needs the Metrics it shows: they stay ticked while it is.
const BRINGERS = ["dashboard", "deck", "workflow"];
const ROLES: Record<string, string> = { admin: "Admin", member: "Member", guest: "Guest", owner: "Owner" };

/** Everything the report lists, as items to tick; a kind with more records than the report lists is not offered (it comes in whole). */
function itemsOf(c: ImportContents): ChooserItem[] {
  return SECTIONS.filter((s) => c.listed[s.plural]).flatMap((s) => c[s.plural].map((r): ChooserItem => ({ kind: s.kind, id: r.n, name: r.name, group: r.group ?? null, uses: r.uses, values: r.values, lastPeriod: r.lastPeriod, note: r.role ? (ROLES[r.role] ?? r.role) : undefined })));
}
/** The header that says what is ticked: a kind that is ticked whole (or not offered) is left out, so a file taken whole sends nothing. */
function selectionHeader(c: ImportContents, items: ChooserItem[], chosen: Set<string>): string | null {
  const out: Partial<Record<ImportKind, string>> = {};
  for (const s of SECTIONS) {
    if (!c.listed[s.plural]) continue;
    const mine = items.filter((i) => i.kind === s.kind);
    const ticked = mine.filter((i) => chosen.has(itemKey(i)));
    if (ticked.length !== mine.length) out[s.plural] = encodeOrdinals(ticked.map((i) => i.id));
  }
  return Object.keys(out).length ? JSON.stringify(out) : null;
}

const KINDS: [string, string][] = [["metric", "Metrics"], ["group", "Groups"], ["person", "People (held as invitations)"], ["dashboard", "Dashboards"], ["deck", "Decks"], ["workflow", "Workflows"], ["value", "Values"], ["target", "Targets"], ["projection", "Projections"], ["note", "Value Notes"], ["lock", "Locks"], ["alert", "Alerts (made paused)"], ["contact", "Contacts"]];

/** Picks a Workspace Export file, shows what it holds, and imports it once the person has confirmed. */
export function ImportForm() {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [sure, setSure] = useState(false);
  // The first check lists everything the file holds (`base`); the person ticks from it, and the file is checked again with the choice.
  const [base, setBase] = useState<Report | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [step, setStep] = useState<"choose" | "check">("choose");
  const items = useMemo(() => (base ? itemsOf(base.contents) : []), [base]);
  const selection = base ? selectionHeader(base.contents, items, ticked) : null;
  // The file lives in state, not only in the input: the report view replaces the form, and the input with it, yet the same file is sent again to import.
  const [chosen, setChosen] = useState<File | null>(null);

  async function post(headers: Record<string, string>, first = false) {
    const f = chosen;
    if (!f) return setError("Choose the file first.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/workspace-import", { method: "POST", headers: { "x-ziffr-import": "1", "content-type": "application/octet-stream", ...headers }, body: f });
      const body = (await res.json().catch(() => null)) as { id?: string; report?: Report; error?: string } | null;
      if (res.ok && body?.report) {
        setBusy(false);
        if (first) {
          setBase(body.report);
          setTicked(new Set(itemsOf(body.report.contents).map(itemKey)));
          setStep("choose");
        } else setStep("check");
        return setReport(body.report);
      }
      if (res.ok && body?.id) return router.push(`/welcome/import/${body.id}`);
      setError(body?.error ?? UNEXPECTED);
    } catch {
      setError(UNEXPECTED);
    }
    setBusy(false);
  }
  const check = (e: React.FormEvent) => {
    e.preventDefault();
    void post({ "x-ziffr-import-mode": "check" }, true);
  };
  // The choice is sent again with the check, so the report (and the confirmation that belongs to it) is about what will be imported.
  const checkChoice = () => void post({ "x-ziffr-import-mode": "check", ...(selection ? { "x-ziffr-import-selection": selection } : {}) });
  const startOver = () => { setReport(null); setBase(null); setSure(false); setChosen(null); setStep("choose"); };

  if (base && step === "choose") {
    const left = items.filter((i) => !ticked.has(itemKey(i)));
    return (
      <div className="space-y-4">
        <h2 className="text-base font-medium">Choose what comes in</h2>
        <p className="text-sm text-muted-foreground">
          This file would make a Workspace called <strong>{base.workspaceName}</strong>. Everything is ticked to start. A dashboard, deck or Workflow brings the Metrics it shows. Nothing has been written yet.
        </p>
        <ItemChooser items={items} sections={SECTIONS} chosen={ticked} onChange={setTicked} bringers={BRINGERS} searchHint="Find a Metric or dashboard" />
        {SECTIONS.some((s) => !base.contents.listed[s.plural]) && <p className="text-sm text-muted-foreground">Too long to choose from one by one, so they come in whole: {SECTIONS.filter((s) => !base.contents.listed[s.plural]).map((s) => s.title.split(" (")[0]!.toLowerCase()).join(", ")}.</p>}
        <div className="sticky bottom-0 z-20 -mx-6 flex items-center gap-3 border-t border-border bg-card px-6 py-3 max-md:bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom))]">
          <div className="min-w-0 flex-1 text-sm"><b className="tabular-nums">{(items.length - left.length).toLocaleString("en")}</b> of {items.length.toLocaleString("en")} chosen<div className="truncate text-muted-foreground">{left.length ? `${left.length.toLocaleString("en")} left out by you` : "Everything is in"}</div></div>
          <Button type="button" className="min-h-11" disabled={busy || ticked.size === 0} onClick={checkChoice}>{busy ? "Checking" : "Check your choice"}</Button>
        </div>
        <Button variant="outline" className="w-full" disabled={busy} onClick={startOver}>Choose another file</Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  if (report) {
    const rows = KINDS.filter(([k]) => report.counts[k]);
    return (
      <div className="space-y-4">
        <h2 className="text-base font-medium">What this file would make</h2>
        <p className="text-sm">
          A new Workspace called <strong>{report.workspaceName}</strong>, with you as its Owner. Nothing has been written yet.
        </p>
        {report.selected && (
          <div className="text-sm">
            <p className="font-medium">Left out ({report.selected.leftOut.length.toLocaleString("en")})</p>
            <ul className="max-h-64 space-y-1 overflow-auto">
              {report.selected.leftOut.map((l, i) => (
                <li key={i} className="[overflow-wrap:anywhere]"><span className="font-medium">{l.kind}: {l.name}.</span> <span className="text-muted-foreground">{l.byYou ? "You unticked it." : l.why}</span></li>
              ))}
              {report.selected.leftOut.length === 0 && <li className="text-muted-foreground">Nothing.</li>}
            </ul>
          </div>
        )}
        <ul className="space-y-1 text-sm">
          {rows.map(([k, label]) => (
            <li key={k} className="flex justify-between">
              <span>{label}</span>
              <span>{report.counts[k]!.toLocaleString("en")}</span>
            </li>
          ))}
          <li className="flex justify-between">
            <span>Sum of all values</span>
            <span>{report.valuesTotal.sum.toLocaleString("en")}</span>
          </li>
        </ul>
        {report.contacts.length > 0 && (
          <div className="text-sm">
            <p className="font-medium">Contacts, with their email addresses</p>
            <p className="text-muted-foreground">Email addresses travel in the file; chat links never do. Nobody is written to or asked until you open the Workspace.</p>
            <ul className="mt-1 max-h-48 space-y-1 overflow-auto">
              {report.contacts.map((c, i) => (
                <li key={i}>
                  {c.name}
                  {c.email ? `, ${c.email}` : ", no address"}
                </li>
              ))}
            </ul>
            {!report.contactsListed && <p className="text-muted-foreground">The list shows the first of them.</p>}
          </div>
        )}
        {report.leftOut.length > 0 && (
          <div className="text-sm">
            <p className="font-medium">Left out</p>
            <ul className="space-y-1">
              {report.leftOut.map((l) => (
                <li key={l.kind}>
                  {l.count.toLocaleString("en")} {l.kind}: {l.why}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          No mail is sent, no Prompt asked, no Alert delivered and no Webhook fired by the import. Your Alerts are made paused. Your Plan&apos;s limits apply and cannot be changed by a file.
        </p>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox checked={sure} onCheckedChange={(v) => setSure(v === true)} /> I have read this and want to import it.
        </label>
        <Button className="w-full" disabled={busy || !sure} onClick={() => void post({ "x-ziffr-import-confirm": report.confirmation, ...(selection ? { "x-ziffr-import-selection": selection } : {}) })}>
          {busy ? "Sending the file" : "Import this file"}
        </Button>
        <Button variant="outline" className="w-full" disabled={busy} onClick={() => { setSure(false); setStep("choose"); }}>
          Back to the choice
        </Button>
        <Button variant="outline" className="w-full" disabled={busy} onClick={startOver}>
          Choose another file
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <form className="space-y-3" onSubmit={check}>
      <div className="text-sm">
        <label htmlFor="workspace-export-file" className="mb-2 block font-medium">Workspace Export file</label>
        <input ref={file} id="workspace-export-file" type="file" accept=".jsonl,.gz,.jsonl.gz,application/gzip,application/x-ndjson,text/plain" className="sr-only" onChange={(e) => { setChosen(e.target.files?.[0] ?? null); setError(null); }} />
        <Button type="button" variant="outline" className={`${PHONE_BUTTON} justify-center`} disabled={busy} onClick={() => file.current?.click()}>
          <Upload aria-hidden /> {chosen ? "Choose another file" : "Choose the file"}
        </Button>
        <p className="mt-2 break-all text-muted-foreground" aria-live="polite">{chosen?.name ?? "No file chosen yet."}</p>
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Checking the file" : "Continue"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
