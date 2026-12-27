"use client";
// "In Workspaces this assistant creates" (spec 0134, GLOSSARY: Assistant Connection): what the assistant may do in a
// Workspace it makes, ticked beforehand. Shared by the consent screen and Connected assistants. The core checks it again.
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { ASSISTANT_SCOPES, type Scope } from "@ziffr/core/actor";
import { SCOPE_HINT, SCOPE_LABEL } from "@/lib/assistant-scopes";
import { SelectAllScopes } from "@/components/select-all-scopes";
import { selectAllScopes } from "@/app/oauth/authorize/consent-choice";

/** The ticks for new Workspaces; the permission to create is not among them. */
export function NewWorkspaceTicks({ scopes, onChange }: { scopes: Scope[]; onChange: (s: Scope[]) => void }) {
  const listed = ASSISTANT_SCOPES.filter((s) => s !== "workspaces:create");
  const tickable = selectAllScopes(listed, []);
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="text-sm font-medium">In Workspaces this assistant creates</legend>
      <p className="text-xs text-muted-foreground">What it may do there, from the moment it creates one. You would be the Owner.</p>
      <SelectAllScopes listed={listed} tickable={tickable} current={scopes} onChange={onChange} className="gap-2 font-medium" hint={tickable.length < listed.length ? "Leaves out what can message others or change things for everyone: tick those on their own." : undefined} />
      {listed.map((s) => (
        <label key={s} className="flex min-h-11 items-start gap-2 py-1 text-sm">
          <NativeCheckbox checked={scopes.includes(s)} onChange={(e) => onChange(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} className="mt-0.5" />
          <span className="min-w-0">
            {SCOPE_LABEL[s]}
            {SCOPE_HINT[s] && <span className="block text-xs text-muted-foreground">{SCOPE_HINT[s]}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
