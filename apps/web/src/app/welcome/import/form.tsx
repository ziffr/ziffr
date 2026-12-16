"use client";
// The file picker of New Workspace > From a Workspace Export (spec 0040 ticket 9, spec 0111 ticket 4): the file is sent
// once to be checked, which writes nothing and answers with a report (counts, sums, the Contacts' list, what is left
// out and why); the person reads it and confirms, and the same file is sent again with the report's confirmation to be
// imported. Then the job is followed on its progress page.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { UNEXPECTED } from "@/lib/action-error";
import { PHONE_BUTTON } from "@/app/setup/phone";

type Report = {
  version: number; workspaceName: string; counts: Record<string, number>; valuesTotal: { count: number; sum: number };
  contacts: { name: string; email: string | null }[]; contactsListed: boolean; leftOut: { kind: string; count: number; why: string }[];
  invitations: number; mustConfirm: boolean; confirmation: string;
};

const KINDS: [string, string][] = [["metric", "Metrics"], ["group", "Groups"], ["person", "People (held as invitations)"], ["dashboard", "Dashboards"], ["deck", "Decks"], ["workflow", "Workflows"], ["value", "Values"], ["target", "Targets"], ["projection", "Projections"], ["note", "Value Notes"], ["lock", "Locks"], ["alert", "Alerts (made paused)"], ["contact", "Contacts"]];

/** Picks a Workspace Export file, shows what it holds, and imports it once the person has confirmed. */
export function ImportForm() {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [sure, setSure] = useState(false);
  // The file lives in state, not only in the input: the report view replaces the form, and the input with it, yet the same file is sent again to import.
  const [chosen, setChosen] = useState<File | null>(null);

  async function post(headers: Record<string, string>) {
    const f = chosen;
    if (!f) return setError("Choose the file first.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/workspace-import", { method: "POST", headers: { "x-ziffr-import": "1", "content-type": "application/octet-stream", ...headers }, body: f });
      const body = (await res.json().catch(() => null)) as { id?: string; report?: Report; error?: string } | null;
      if (res.ok && body?.report) {
        setBusy(false);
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
    void post({ "x-ziffr-import-mode": "check" });
  };

  if (report) {
    const rows = KINDS.filter(([k]) => report.counts[k]);
    return (
      <div className="space-y-4">
        <h2 className="text-base font-medium">What this file would make</h2>
        <p className="text-sm">
          A new Workspace called <strong>{report.workspaceName}</strong>, with you as its Owner. Nothing has been written yet.
        </p>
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
        <Button className="w-full" disabled={busy || !sure} onClick={() => void post({ "x-ziffr-import-confirm": report.confirmation })}>
          {busy ? "Sending the file" : "Import this file"}
        </Button>
        <Button variant="outline" className="w-full" disabled={busy} onClick={() => { setReport(null); setSure(false); setChosen(null); }}>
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
        {busy ? "Checking the file" : "Check the file"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
