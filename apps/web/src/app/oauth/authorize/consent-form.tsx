"use client";
// The consent screen's form (spec 0023, GLOSSARY: Access Key): who is asking, as the assistant names itself and
// where it sends the person back, then two questions asked once (spec 0089): which Workspaces (a tick each, one default;
// left out with only one) and what it may do there (only reading ticked to begin with), a permission narrowed to some
// Workspaces only on the person's click; then until when. The assistant's name is its own claim, shown as text, never as a link or markup.
import { startTransition, useActionState, useState, useSyncExternalStore, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Input } from "@/components/ui/input";
import { NEW_WORKSPACE_SCOPES, type Scope } from "@ziffr/core/actor";
import { NewWorkspaceTicks } from "@/components/assistant-new-workspaces";
import { READING, SCOPE_HINT, SCOPE_LABEL } from "@/lib/assistant-scopes";
import { answerConsent, type ConsentState } from "./actions";
import { AFTER_YES_SCOPES, allowedLine, appliesTo, blocker, chosenWorkspaces, isNarrowed, narrow, offeredScopes, offers, OUTWARD_SCOPES, OWN_TICK_SCOPES, rows, selectAllScopes, selectAllWorkspaces, widen, type Choice, type ConsentWorkspace } from "./consent-choice";

/** A question's heading with its "Select all" and "Clear". */
function Question({ id, children, onAll, onClear }: { id: string; children: string; onAll?: () => void; onClear?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <h2 id={id} className="text-[length:var(--text-base)] font-medium">{children}</h2>
      {onAll && (
        <div className="-mr-2 flex">
          <Button type="button" variant="ghost" size="sm" className="max-md:min-h-11" onClick={onAll} aria-describedby={id}>Select all</Button>
          <Button type="button" variant="ghost" size="sm" className="max-md:min-h-11" onClick={onClear} aria-describedby={id}>Clear</Button>
        </div>
      )}
    </div>
  );
}

/** One permission: its tick, what it covers and, with several Workspaces, the control that narrows it to some. */
function Permission({ scope, workspaces, choice, onChange }: { scope: Scope; workspaces: ConsentWorkspace[]; choice: Choice; onChange: (c: Choice) => void }) {
  const [open, setOpen] = useState(false);
  const on = choice.scopes.includes(scope);
  const chosen = chosenWorkspaces(workspaces, choice);
  const offering = chosen.filter((w) => offers(w, scope));
  const applies = appliesTo(workspaces, choice, scope);
  const missing = chosen.filter((w) => !offers(w, scope));
  const narrowed = isNarrowed(workspaces, choice, scope);
  const control = on && workspaces.length > 1 && offering.length > 0 && (chosen.length > 1 || narrowed);
  const state = narrowed ? `${applies.length} of ${chosen.length} Workspaces` : "All chosen";
  return (
    <li className="py-1">
      <div className="flex flex-wrap items-start justify-between gap-x-2">
        <label className="flex min-w-0 flex-1 basis-40 items-start gap-2 py-1 text-sm max-md:min-h-11">
          <NativeCheckbox checked={on} onChange={(e) => onChange({ ...choice, scopes: e.target.checked ? [...choice.scopes, scope] : choice.scopes.filter((x) => x !== scope) })} className="mt-0.5" />
          <span>
            {SCOPE_LABEL[scope]}
            {/* On a line of its own, so the label never wraps beside it. */}
            {SCOPE_HINT[scope] && <span className="block text-xs text-muted-foreground">{SCOPE_HINT[scope]}</span>}
            {OUTWARD_SCOPES.includes(scope) && <span className="block text-xs text-muted-foreground">Can message other people, so “Select all” leaves it out: tick it on its own.</span>}
            {OWN_TICK_SCOPES.includes(scope) && <span className="block text-xs text-muted-foreground">{scope === "feeds:propose" ? "A Feed lets a program write values, so “Select all” leaves this out: tick it on its own." : scope === "decks:write" || scope === "analyses:write" ? "It can delete, so “Select all” leaves it out: tick it on its own." : "Changes things for everyone in the Workspace, so “Select all” leaves it out: tick it on its own."}</span>}
            {AFTER_YES_SCOPES.includes(scope) && <span className="block text-xs text-muted-foreground">“Select all” leaves it out: tick it on its own.</span>}
            {missing.length > 0 && <span className="block text-xs break-words text-muted-foreground">Not offered in {missing.map((w) => w.name).join(", ")}.</span>}
          </span>
        </label>
        {control && (
          <Button type="button" variant={narrowed ? "secondary" : "ghost"} size="sm" className="ml-auto max-md:min-h-11" aria-expanded={open} aria-label={`${SCOPE_LABEL[scope]}: ${state}`} onClick={() => setOpen(!open)}>
            {state}
            <ChevronDown aria-hidden className={open ? "rotate-180" : undefined} />
          </Button>
        )}
      </div>
      {control && open && (
        <fieldset className="mb-1 ml-6 min-w-0 border-l border-border pl-3">
          <legend className="sr-only">{SCOPE_LABEL[scope]}: in which Workspaces</legend>
          {offering.map((w) => (
            <label key={w.id} className="flex min-h-11 items-center gap-2 text-sm">
              <NativeCheckbox checked={applies.includes(w)} onChange={(e) => onChange(narrow(workspaces, choice, scope, w.id, e.target.checked))} />
              <span className="min-w-0 break-words">{w.name}</span>
            </label>
          ))}
          {narrowed && <Button type="button" variant="outline" size="sm" className="max-md:min-h-11" onClick={() => onChange(widen(choice, scope))}>All chosen</Button>}
        </fieldset>
      )}
    </li>
  );
}

/** The form; the server checks everything again. */
export function ConsentForm({ request, clientName, returnHost, onThisComputer, workspaces, currentWorkspace, requested, endsOn, latest, maxWorkspaces }: {
  request: string; clientName: string; returnHost: string; onThisComputer: boolean;
  workspaces: ConsentWorkspace[]; currentWorkspace: string; requested: Scope[]; endsOn: string; latest: string; maxWorkspaces: number;
}) {
  const [state, act, pending] = useActionState<ConsentState, FormData>(answerConsent, { error: null });
  // Only reading is ticked at first, even when the assistant asked for more: writing is the person's own choice. Only
  // the Workspace the person was in is ticked at first.
  const first = requested.filter((s) => READING.includes(s));
  const here = workspaces.some((w) => w.id === currentWorkspace) ? currentWorkspace : workspaces[0]?.id ?? "";
  const [choice, setChoice] = useState<Choice>(() => ({ workspaces: here ? [here] : [], scopes: first.length ? first : ["metrics:read"], only: {} }));
  const [chosenDefault, setChosenDefault] = useState(here);
  const [forNew, setForNew] = useState<Scope[]>(NEW_WORKSPACE_SCOPES);
  // Ticks clicked before the page is live would not be sent, so Connect waits for it.
  const live = useSyncExternalStore(() => () => {}, () => true, () => false);
  const sent = rows(workspaces, choice);
  // The default is always one of the ticked rows.
  const def = sent.some((r) => r.id === chosenDefault) ? chosenDefault : sent[0]?.id ?? "";
  const several = workspaces.length > 1;
  const why = blocker(workspaces, choice, maxWorkspaces);
  const listed = offeredScopes(workspaces);
  const creates = sent.some((r) => r.scopes.includes("workspaces:create"));
  // Sent without the form's own action, which would reset the ticks on screen after a refusal.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => act(data));
  };
  if (!workspaces.length) return <p className="mx-auto mt-16 max-w-md text-sm text-muted-foreground">You have no workspace of your own to connect an assistant to yet.</p>;
  return (
    <form action={act} onSubmit={submit} className="mx-auto mt-12 max-w-md space-y-5">
      <input type="hidden" name="request" value={request} />
      <input type="hidden" name="default" value={def} />
      {/* What is sent: one Workspace each, with its own permissions. */}
      {sent.map((r) => (
        <div key={r.id} hidden>
          <input type="hidden" name="workspace" value={r.id} />
          {r.scopes.map((s) => <input key={s} type="hidden" name={`scope:${r.id}`} value={s} />)}
        </div>
      ))}
      <div>
        <h1 className="text-[length:var(--text-2xl)] leading-tight">Connect an assistant to Ziffr?</h1>
        <p className="mt-2 text-sm">
          An assistant that <em>says it is</em> <strong className="break-words">“{clientName}”</strong> asks to work in Ziffr for you. It will see no more than you do, and only what you allow here.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">After you answer, you go back to <strong className="text-foreground">{returnHost}</strong>. Connect only if you started this from that assistant just now.</p>
        {onThisComputer && <p className="mt-2 rounded-[var(--radius-control)] border border-border p-2 text-sm">This assistant runs on your own computer. Any program there can claim its name: connect only if you started it yourself.</p>}
      </div>
      {several && (
        <section aria-labelledby="which-h">
          <Question id="which-h" onAll={() => setChoice((c) => selectAllWorkspaces(workspaces, c, maxWorkspaces))} onClear={() => setChoice((c) => ({ ...c, workspaces: [] }))}>Which Workspaces?</Question>
          <RadioGroup value={def} onValueChange={(v) => setChosenDefault(String(v))} aria-labelledby="which-h" className="gap-0 divide-y divide-border rounded-[var(--radius-control)] border border-border px-3">
            {workspaces.map((w) => {
              const on = choice.workspaces.includes(w.id);
              return (
                <div key={w.id} className="flex items-center gap-3">
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-1 text-sm">
                    <NativeCheckbox checked={on} onChange={(e) => setChoice((c) => ({ ...c, workspaces: e.target.checked ? [...c.workspaces, w.id] : c.workspaces.filter((x) => x !== w.id) }))} />
                    <span className="min-w-0 break-words">{w.name}</span>
                  </label>
                  <label className="flex min-h-11 shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    <RadioGroupItem value={w.id} disabled={!on} aria-label={`Make ${w.name} the default`} />
                    Default
                  </label>
                </div>
              );
            })}
          </RadioGroup>
          <p className="mt-2 text-xs text-muted-foreground">The default is the workspace the assistant reads from when you do not name one. Every change the assistant makes names the workspace it is for.{workspaces.length > maxWorkspaces && ` Tick at most ${maxWorkspaces} here. You can add more afterwards in your settings.`}</p>
        </section>
      )}
      <section aria-labelledby="may-h">
        <Question id="may-h" onAll={() => setChoice((c) => ({ ...c, scopes: selectAllScopes(listed, c.scopes) }))} onClear={() => setChoice((c) => ({ ...c, scopes: [] }))}>What may it do there?</Question>
        {!several && <p className="text-sm text-muted-foreground">In <strong className="break-words text-foreground">{workspaces[0].name}</strong></p>}
        <ul className="mt-1 divide-y divide-border">
          {listed.map((s) => <Permission key={s} scope={s} workspaces={workspaces} choice={choice} onChange={setChoice} />)}
        </ul>
      </section>
      {creates && (
        <>
          <NewWorkspaceTicks scopes={forNew} onChange={setForNew} />
          <input type="hidden" name="new_scopes" value={forNew.join(" ")} />
        </>
      )}
      <label className="flex flex-col text-xs text-muted-foreground">Until (the end of this day, UTC)<Input type="date" name="ends_on" defaultValue={endsOn} max={latest} className="mt-1 w-44" /></label>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="space-y-2">
        <p role="status" className="text-sm break-words">{why ?? allowedLine(workspaces, choice)}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="answer" value="allow" disabled={!live || pending || why !== null}>Connect</Button>
          <Button type="submit" name="answer" value="deny" variant="outline" disabled={pending}>Cancel</Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">You can disconnect it at any time under Settings, Connected assistants.</p>
    </form>
  );
}
