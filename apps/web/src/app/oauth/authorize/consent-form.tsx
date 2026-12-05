"use client";
// The consent screen's form (spec 0023, GLOSSARY: Access Key): who is asking, as the assistant names itself and
// where it sends the person back, then their Workspaces (one or several, spec 0089: a tick, what it may do there, one default),
// what it may do (only reading ticked to begin with) and until
// when. The assistant's name is its own claim, shown as text, never as a link or markup.
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Input } from "@/components/ui/input";
import type { Scope } from "@ziffr/core/actor";
import { ASSISTANT_SCOPES, CREATING_SCOPES } from "@ziffr/core/actor";
import { answerConsent, type ConsentState } from "./actions";

const SCOPE_LABEL: Record<Scope, string> = { "metrics:read": "Read metrics and their values", "values:submit": "Submit values", "metrics:write": "Create metrics", "metrics:edit": "Change metrics", "dashboards:read": "Read dashboards", "dashboards:write": "Build dashboards", "alerts:write": "Manage alerts", "actions:read": "Read your questions and tasks", "actions:write": "Answer questions and tasks for you", "values:approve": "Approve values", "view-links:write": "Manage View Links", "usage:read": "Read usage figures", "workflows:write": "Build workflows", "workflows:people": "Name who approves and who is told", "shares:write": "Share and answer access requests", "groups:write": "Manage groups", "people:write": "Invite and remove people", "shares:propose": "Propose sharing a dashboard of yours", "tags:write": "Rename and merge Tags", "feeds:write": "Create, rename and delete Feeds", "workflows:run": "Run Workflows now" };
/** What a scope covers, where its label alone does not say. */
const SCOPE_HINT: Partial<Record<Scope, string>> = { "shares:propose": "it only prepares the sharing, in your Actions: nothing is shared or sent until you confirm it in Ziffr yourself", "metrics:edit": "targets, Target Series, Projections, the Unusual Value check, how values come in and who sends them, for the Metrics you own or edit" };
const READING: Scope[] = ["metrics:read", "dashboards:read"];

/** What a row's choice allows, in plain words. */
function summary(scopes: Scope[]): string {
  const more = scopes.filter((s) => !READING.includes(s));
  if (!more.length) return "Reads Metrics and dashboards";
  if (more.length === 1 && more[0] === "values:submit") return "Reads and sends values";
  return "Reads and makes changes";
}

/** The form; the server checks everything again. */
export function ConsentForm({ request, clientName, returnHost, onThisComputer, workspaces, currentWorkspace, requested, endsOn, latest }: {
  request: string; clientName: string; returnHost: string; onThisComputer: boolean;
  workspaces: { id: string; name: string; canCreate: boolean }[]; currentWorkspace: string; requested: Scope[]; endsOn: string; latest: string;
}) {
  const [state, act, pending] = useActionState<ConsentState, FormData>(answerConsent, { error: null });
  // Only reading is ticked at first, even when the assistant asked for more: writing is the person's own choice, per
  // Workspace. Only the Workspace the person was in is ticked at first.
  const first = requested.filter((s) => READING.includes(s));
  const start: Scope[] = first.length ? first : ["metrics:read"];
  const here = workspaces.some((w) => w.id === currentWorkspace) ? currentWorkspace : workspaces[0]?.id ?? "";
  const [rows, setRows] = useState<Record<string, { on: boolean; scopes: Scope[] }>>(() => Object.fromEntries(workspaces.map((w) => [w.id, { on: w.id === here, scopes: start }])));
  const [chosen, setChosen] = useState(here);
  const ticked = workspaces.filter((w) => rows[w.id]?.on);
  // The default is always one of the ticked rows.
  const def = ticked.some((w) => w.id === chosen) ? chosen : ticked[0]?.id ?? "";
  const several = workspaces.length > 1;
  const set = (id: string, over: Partial<{ on: boolean; scopes: Scope[] }>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...over } }));
  if (!workspaces.length) return <p className="mx-auto mt-16 max-w-md text-sm text-muted-foreground">You have no workspace of your own to connect an assistant to yet.</p>;
  return (
    <form action={act} className="mx-auto mt-12 max-w-md space-y-5">
      <input type="hidden" name="request" value={request} />
      <input type="hidden" name="default" value={def} />
      <div>
        <h1 className="text-[length:var(--text-2xl)] leading-tight">Connect an assistant to Ziffr?</h1>
        <p className="mt-2 text-sm">
          An assistant that <em>says it is</em> <strong className="break-words">“{clientName}”</strong> asks to work in Ziffr for you. It will see no more than you do, and only what you allow here.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">After you answer, you go back to <strong className="text-foreground">{returnHost}</strong>. Connect only if you started this from that assistant just now.</p>
        {onThisComputer && <p className="mt-2 rounded-[var(--radius-control)] border border-border p-2 text-sm">This assistant runs on your own computer. Any program there can claim its name: connect only if you started it yourself.</p>}
      </div>
      <RadioGroup value={def} onValueChange={(v) => setChosen(String(v))} className="gap-3">
        {workspaces.map((w) => {
          const row = rows[w.id];
          const shown = ASSISTANT_SCOPES.filter((s) => w.canCreate || !CREATING_SCOPES.includes(s));
          return (
            <fieldset key={w.id} className="min-w-0 rounded-[var(--radius-control)] border border-border p-3">
              <legend className="sr-only">{w.name}</legend>
              <div className="flex items-start gap-3">
                {several ? (
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm">
                    <NativeCheckbox name="workspace" value={w.id} checked={row.on} onChange={(e) => set(w.id, { on: e.target.checked })} />
                    <span className="min-w-0"><strong className="break-words">{w.name}</strong>{row.on && <span className="block text-xs text-muted-foreground">{summary(row.scopes)}</span>}</span>
                  </label>
                ) : (
                  <div className="min-w-0 flex-1 text-sm"><input type="hidden" name="workspace" value={w.id} /><strong className="break-words">{w.name}</strong><span className="block text-xs text-muted-foreground">{summary(row.scopes)}</span></div>
                )}
                {several && (
                  <label className="flex min-h-11 shrink-0 items-center gap-2 text-sm">
                    <RadioGroupItem value={w.id} disabled={!row.on} aria-label={`Make ${w.name} the default`} />
                    Default
                  </label>
                )}
              </div>
              {row.on && (
                <div className="mt-2 space-y-1.5">
                  <p className="text-xs text-muted-foreground">It may</p>
                  {shown.map((s) => (
                    <label key={s} className="flex items-start gap-2 py-1 text-sm max-md:min-h-11">
                      <NativeCheckbox name={`scope:${w.id}`} value={s} checked={row.scopes.includes(s)} onChange={(e) => set(w.id, { scopes: e.target.checked ? [...row.scopes, s] : row.scopes.filter((x) => x !== s) })} className="mt-0.5" />
                      <span>
                        {SCOPE_LABEL[s]}
                        {/* On a line of its own, so the label never wraps beside it. */}
                        {SCOPE_HINT[s] && <span className="block text-xs text-muted-foreground">{SCOPE_HINT[s]}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          );
        })}
      </RadioGroup>
      {several && <p className="text-xs text-muted-foreground">The default is the workspace the assistant reads from when you do not name one. Every change the assistant makes names the workspace it is for.</p>}
      <label className="flex flex-col text-xs text-muted-foreground">Until (the end of this day, UTC)<Input type="date" name="ends_on" defaultValue={endsOn} max={latest} className="mt-1 w-44" /></label>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="answer" value="allow" disabled={pending || !ticked.length || ticked.some((w) => !rows[w.id].scopes.length)}>Connect</Button>
        <Button type="submit" name="answer" value="deny" variant="outline" disabled={pending}>Cancel</Button>
      </div>
      <p className="text-xs text-muted-foreground">You can disconnect it at any time under Settings, Connected assistants.</p>
    </form>
  );
}
