"use client";
// "To finish, do this" on the last screen of a guided Pack set-up (spec 0068, amendment 2026-12-09; GLOSSARY: Pack, Feed Key).
// The steps are the Pack author's words, shown as plain text: a link is written out in full and opens only on the person's own
// click, a copy block is text with a copy button and is never run or sent. Steps that use a Feed Key wait for a press, because
// that press makes a Feed and its key; the key then appears once, in a field of Ziffr's own. No step can hold it. The server fills and checks everything.
import { joinedWords } from "@ziffr/core/pack-join-words";
import { Copy, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isActionError, type ActionError } from "@/lib/action-error";
import { otherHosts } from "@ziffr/pack/pack-next";
import type { PackNextState } from "@ziffr/core/pack-set-up-next";
import type { PackNextStep } from "@ziffr/pack/set-up";
import { NOTE } from "./parts";

/** What the screen asks the server for: the steps as they first show, and the steps after the Feed Key was made. */
export type StepActions = {
  read: () => Promise<PackNextState | null | ActionError>;
  finish: () => Promise<{ secret: string; expiresOn: string; joined?: string[] } | ActionError>;
};

function copyText(text: string) {
  void navigator.clipboard?.writeText(text).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select it and copy by hand." }));
}

/** `hosts`: for each step, the other addresses its copy block names. Without `copyable` the text is only shown. */
function List({ steps, hosts, copyable = true }: { steps: PackNextStep[]; hosts: string[][]; copyable?: boolean }) {
  return (
    <ol className="space-y-3 text-sm">
      {steps.map((s, i) => (
        <li key={i} className="space-y-1.5 break-words">
          <p>{i + 1}. {s.text}</p>
          {s.link && <p><a href={s.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center break-all underline underline-offset-4 sm:min-h-8">{s.link}</a></p>}
          {s.copy && (
            <div className="space-y-1.5">
              <pre className="fig overflow-x-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] bg-muted p-2.5 text-sm">{s.copy}</pre>
              {hosts[i]?.length > 0 && (
                <p className="flex items-start gap-2 break-all text-sm font-medium">
                  <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span>This text names an address that is not your Ziffr: {hosts[i].join(", ")}. Check it before you copy or run it.</span>
                </p>
              )}
              {copyable && <Button type="button" variant="outline" className="h-11 sm:h-9" onClick={() => copyText(s.copy!)}><Copy aria-hidden /> Copy</Button>}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

/** The steps in the Preview, before anything is installed: as the author wrote them, with nothing to press. Open where
 * a copy block names another address. */
export function PackStepsPreview({ steps, closed }: { steps: PackNextStep[]; closed: boolean }) {
  const hosts = steps.map((s) => otherHosts(s.copy ?? ""));
  return (
    <details open={!closed || hosts.some((h) => h.length > 0)} className="break-words border-t border-border">
      <summary className="cursor-pointer py-3 font-medium">Steps to finish outside Ziffr <span className="fig font-normal text-muted-foreground">{steps.length}</span></summary>
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">These steps come from the Starter Kit&rsquo;s author. Ziffr fills {"{feedUrl}"} and {"{workspaceName}"} after the set-up.</p>
        <List steps={steps} hosts={hosts} copyable={false} />
      </div>
    </details>
  );
}

/** The steps of this Pack, or nothing where it lists none. */
export function NextSteps({ actions }: { actions: StepActions }) {
  const [state, setState] = useState<PackNextState | ActionError | null>(null);
  const [made, setMade] = useState<{ secret: string; expiresOn: string; joined?: string[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void actions.read().then((r) => setState(r)).catch(() => setState(null)); }, [actions]);
  if (!state || isActionError(state)) return null;
  const make = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await actions.finish();
      if (isActionError(r)) setProblem(r.error);
      else setMade(r);
    } catch {
      setProblem("The key could not be made just now. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="To finish, do this" className="space-y-2">
      <h2 className="text-sm font-medium text-muted-foreground">To finish, do this</h2>
      <p className="text-sm text-muted-foreground">These steps come from the Starter Kit&rsquo;s author.</p>
      <List steps={state.steps} hosts={state.otherHosts} />
      {state.canKey && (
        <div className="space-y-2">
          {made ? (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Your Feed Key, shown once (works until {made.expiresOn})</p>
              <pre className="fig overflow-x-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] bg-muted p-2.5 text-sm">{made.secret}</pre>
              <Button type="button" variant="outline" className="h-11 sm:h-9" onClick={() => copyText(made.secret)}><Copy aria-hidden /> Copy</Button>
              <p className={NOTE}>Ziffr does not keep it for you. If you lose it, make a new one under Connections → Coming in → Feeds.</p>
              {made.joined && made.joined.length > 0 && <p className="break-words text-sm">{joinedWords(made.joined)}</p>}
            </div>
          ) : state.feed !== null ? (
            <p className="break-words text-sm">The Feed &ldquo;{state.feed}&rdquo; was already made for this Starter Kit. A Feed Key is shown only once: if you no longer have it, make a new one under Connections → Coming in → Feeds.</p>
          ) : (
            <Button type="button" variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" disabled={busy} onClick={() => void make()}>Create my Feed Key</Button>
          )}
        </div>
      )}
      {problem && <p role="alert" className={NOTE}>{problem}</p>}
    </section>
  );
}
