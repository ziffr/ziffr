"use client";
// The consent screen for a person with no Workspace (spec 0134, GLOSSARY: Assistant Connection): all the assistant can get is
// to make their first Workspace. The permission to create is not ticked for them; what it may do in that Workspace is chosen
// here, beforehand. The assistant's name is its own claim, shown as text. The core checks everything again.
import { startTransition, useActionState, useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NEW_WORKSPACE_SCOPES, type Scope } from "@ziffr/core/actor";
import { NewWorkspaceTicks } from "@/components/assistant-new-workspaces";
import { SCOPE_HINT, SCOPE_LABEL } from "@/lib/assistant-scopes";
import { answerConsent, type ConsentState } from "./actions";

/** The form; the server checks everything again. */
export function FirstWorkspaceConsentForm({ request, clientName, returnHost, onThisComputer, endsOn, latest }: {
  request: string; clientName: string; returnHost: string; onThisComputer: boolean; endsOn: string; latest: string;
}) {
  const [state, act, pending] = useActionState<ConsentState, FormData>(answerConsent, { error: null });
  const [create, setCreate] = useState(false);
  const [forNew, setForNew] = useState<Scope[]>(NEW_WORKSPACE_SCOPES);
  // Ticks clicked before the page is live would not be sent, so Connect waits for it.
  const live = useSyncExternalStore(() => () => {}, () => true, () => false);
  const why = !create ? `Tick “${SCOPE_LABEL["workspaces:create"]}” to connect.` : forNew.length === 0 ? "Choose what it may do in the new Workspace." : null;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => act(data));
  };
  return (
    <form action={act} onSubmit={submit} className="mx-auto mt-12 max-w-md space-y-5">
      <input type="hidden" name="request" value={request} />
      <input type="hidden" name="first_workspace" value="1" />
      <input type="hidden" name="new_scopes" value={forNew.join(" ")} />
      <div>
        <h1 className="text-[length:var(--text-2xl)] leading-tight">Connect an assistant to Ziffr?</h1>
        <p className="mt-2 text-sm">
          An assistant that <em>says it is</em> <strong className="break-words">“{clientName}”</strong> asks to work in Ziffr for you. You have no Workspace of your own yet, so all it can do now is create your first one, and only after you say yes to it in your chat. It cannot reach a Nordwind Workspace.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">After you answer, you go back to <strong className="text-foreground">{returnHost}</strong>. Connect only if you started this from that assistant just now.</p>
        {onThisComputer && <p className="mt-2 rounded-[var(--radius-control)] border border-border p-2 text-sm">This assistant runs on your own computer. Any program there can claim its name: connect only if you started it yourself.</p>}
      </div>
      <label className="flex min-h-11 items-start gap-2 py-1 text-sm">
        <NativeCheckbox name="create" checked={create} onChange={(e) => setCreate(e.target.checked)} className="mt-0.5" />
        <span className="min-w-0">
          {SCOPE_LABEL["workspaces:create"]}
          {SCOPE_HINT["workspaces:create"] && <span className="block text-xs text-muted-foreground">{SCOPE_HINT["workspaces:create"]}</span>}
        </span>
      </label>
      <NewWorkspaceTicks scopes={forNew} onChange={setForNew} />
      <p className="text-xs text-muted-foreground">It creates one Workspace with this. To let it create more, tick that for it later under Settings, Connected assistants.</p>
      <label className="flex flex-col text-xs text-muted-foreground">Until (the end of this day, UTC)<Input type="date" name="ends_on" defaultValue={endsOn} max={latest} className="mt-1 w-44" /></label>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="space-y-2">
        <p role="status" className="text-sm break-words">{why ?? "It may create your first Workspace."}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="answer" value="allow" disabled={!live || pending || why !== null}>Connect</Button>
          <Button type="submit" name="answer" value="deny" variant="outline" disabled={pending}>Cancel</Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">You can disconnect it under First steps, or under Settings, Connected assistants.</p>
    </form>
  );
}
