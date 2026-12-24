"use client";
// The fields for changing who owns, submits and sees many ticked Metrics at once (spec 0138; GLOSSARY: Metric Owner,
// Submitter, Share, Viewer, Editor, Group), and the words asked before more people see them. The core decides who may
// change what and sends only names the person may know.
import { useEffect, useState } from "react";
import { describeTicked } from "@/app/metrics/bulk-actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import type { BulkPreviewRow } from "@ziffr/core/metric-bulk";
import type { PeopleChoices } from "@ziffr/core/metric-bulk-people";

/** The kinds of change these fields belong to. */
export type PeopleKind = "owner" | "submitters" | "access";

/** What the sheet says under its title. */
export const PEOPLE_EXPLAIN: Record<PeopleKind, string> = {
  owner: "The new owner decides who sees these Metrics and who sends their values. A previous owner stays on as Editor. They are told once.",
  submitters: "Add someone to who submits these Metrics, or take them off. Others stay. Nothing is asked now unless you tick it.",
  access: "Give a person or Group access to these Metrics, or take it away. Access others have stays.",
};

/** The sheet's title for one kind. */
export const peopleTitle = (kind: PeopleKind, many: string) => (kind === "owner" ? `Owner of ${many}` : kind === "submitters" ? `Submitters of ${many}` : `Access to ${many}`);

/** The state of the fields: `input` is what goes to the server, once `ready`. `kind` is null for the other kinds of change. */
export function usePeopleChange(kind: PeopleKind | null, ids: number[]) {
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [who, setWho] = useState("");
  const [role, setRole] = useState<"viewer" | "editor">("viewer");
  const [askNow, setAskNow] = useState(false);
  const [choices, setChoices] = useState<PeopleChoices | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!kind) return;
    let stale = false;
    void describeTicked(kind, ids).then((r) => {
      if (stale) return;
      if (r && typeof r === "object" && "error" in r) setError((r as { error: string }).error);
      else setChoices(r as PeopleChoices);
    });
    return () => { stale = true; };
  }, [kind, ids]);
  // A choice is `p<person id>` or `g<group id>`.
  const person = who.startsWith("p") ? who.slice(1) : undefined;
  const group = who.startsWith("g") ? Number(who.slice(1)) : undefined;
  const input = kind === "owner" ? { to: person } : kind === "submitters" ? { mode, person, askNow: mode === "add" && askNow } : kind === "access" ? { mode, person, group, role } : null;
  const name = person ? choices?.people.find((p) => p.id === person) : undefined;
  return {
    kind, mode, who, role, askNow, choices, error, input, ready: kind !== null && who !== "",
    name: group !== undefined ? choices?.groups.find((g) => g.id === group)?.name : name?.name, contact: name ? !name.member : false,
    setMode: (m: "add" | "remove") => { setMode(m); setWho(""); setAskNow(false); },
    setWho, setRole, setAskNow,
  };
}

type Change = ReturnType<typeof usePeopleChange>;

/** Add or Remove, who, and what goes with it. `onPick` drops the old "What happens". */
export function PeopleFields({ change, total, onPick }: { change: Change; total: number; onPick: () => void }) {
  const { kind, mode, choices, who, role, askNow } = change;
  if (!kind) return null;
  const removing = kind !== "owner" && mode === "remove";
  const shown = <T extends { count?: number }>(all: T[]) => (removing ? all.filter((x) => x.count) : all);
  const label = (x: { name: string; count?: number }) => (removing ? `${x.name} · ${x.count} of ${total}` : x.name);
  const people = shown(choices?.people ?? []);
  const groups = shown(choices?.groups ?? []);
  return (
    <>
      {kind !== "owner" && (
        <fieldset className="flex gap-2">
          <legend className="sr-only">Add or remove</legend>
          {(["add", "remove"] as const).map((m) => (
            <Button key={m} type="button" variant={mode === m ? "default" : "outline"} aria-pressed={mode === m} className="min-h-11 flex-1 sm:min-h-9" onClick={() => { change.setMode(m); onPick(); }}>
              {m === "add" ? "Add" : "Remove"}
            </Button>
          ))}
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {kind === "owner" ? "New owner" : kind === "submitters" ? "Submitter" : "Person or Group"}
        <NativeSelect className="min-h-11 text-base sm:min-h-9 sm:text-sm" value={who} disabled={!choices} onChange={(e) => { change.setWho(e.target.value); onPick(); }}>
          <option value="">{choices ? "Pick one" : "Looking…"}</option>
          {people.map((p) => <option key={p.id} value={`p${p.id}`}>{label(p)}{!p.member ? " (Contact)" : p.guest ? " (Guest)" : ""}</option>)}
          {groups.length > 0 && <optgroup label="Groups">{groups.map((g) => <option key={g.id} value={`g${g.id}`}>{label(g)}</option>)}</optgroup>}
        </NativeSelect>
      </label>
      {removing && choices && people.length + groups.length === 0 && <p className="text-muted-foreground">Nobody to take off.</p>}
      {kind === "access" && mode === "add" && (
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          As
          <NativeSelect className="min-h-11 text-base sm:min-h-9 sm:text-sm" value={role} onChange={(e) => { change.setRole(e.target.value as "viewer" | "editor"); onPick(); }}>
            <option value="viewer">Viewer</option>
            <option value="editor">Editor</option>
          </NativeSelect>
        </label>
      )}
      {kind === "submitters" && mode === "add" && (
        <label className="flex min-h-11 items-center gap-2 sm:min-h-8">
          <NativeCheckbox checked={askNow} onChange={(e) => change.setAskNow(e.target.checked)} />
          <span>Ask them now<span className="block text-xs text-muted-foreground">One message listing all of them. Otherwise the next scheduled ask includes them.</span></span>
        </label>
      )}
    </>
  );
}

/** Before more people see Metrics: who, what they get, and the Metrics by name. Apply is the yes. */
export function PeopleConfirm({ change, rows }: { change: Change; rows: BulkPreviewRow[] | null }) {
  const { kind, mode, name, role, contact, choices } = change;
  const concerned = rows?.filter((r) => r.outcome === "change") ?? [];
  // A new owner who does not see a Metric yet will: named here too.
  if (kind === "owner") {
    const unseen = concerned.filter((r) => "unseen" in r && r.unseen);
    return name && unseen.length > 0 ? <Names rows={unseen}>{name} does not see these Metrics yet and will see them, with their values and history:</Names> : null;
  }
  if (mode !== "add" || (kind !== "submitters" && kind !== "access") || !name || concerned.length === 0) return null;
  const openTotal = concerned.some((r) => choices?.openTotals?.includes(r.id));
  return (
    <Names rows={concerned} after={openTotal && <p>One of them is an open Total: whoever you share it with learns its sums, also without seeing the Metrics it adds up.</p>}>
      {kind === "access"
        ? `${name} will see these Metrics, with their values and history${role === "editor" ? ", and can change them and who submits them" : ""}:`
        : contact
          ? `${name} does not sign in. ${name} can be asked for the values of these Metrics and send them in:`
          : `${name} will see these Metrics, with their values and history, and can send in their values:`}
    </Names>
  );
}

/** The words before the Metrics they are about, by name. */
function Names({ children, rows, after }: { children: React.ReactNode; rows: BulkPreviewRow[]; after?: React.ReactNode }) {
  return (
    <Alert role="note" className="block">
      <p>{children}</p>
      <ul className="max-h-40 list-disc overflow-y-auto pl-5">
        {rows.map((r) => <li key={r.id} className="[overflow-wrap:anywhere]">{r.name}</li>)}
      </ul>
      {after}
    </Alert>
  );
}
