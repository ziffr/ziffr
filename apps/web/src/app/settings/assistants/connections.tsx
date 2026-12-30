"use client";
// The list under Connected assistants (spec 0023 and 0089, GLOSSARY: Assistant Connection, Access Key): one card per
// assistant the person connected, one row per Workspace with what it may do there and which one is its default, a sheet
// to change a row or take it away, Add a Workspace and a confirmed Disconnect everywhere. Only the person, signed in,
// may widen what an assistant may do: the actions only call the core, which checks every id again.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useConfirm } from "@/components/confirm-dialog";
import { addAssistantWorkspace, disconnectAssistant, disconnectAssistantEverywhere, makeAssistantDefault, setAssistantNewWorkspaceScopes, setAssistantScopes } from "@/app/assistant-actions";
import { NewWorkspaceTicks } from "@/components/assistant-new-workspaces";
import { SCOPE_HINT, SCOPE_LABEL, summary } from "@/lib/assistant-scopes";
import type { AssistantCard, AssistantRow } from "@ziffr/core/assistant-connections";
import { ASSISTANT_SCOPES, CREATING_SCOPES, type Scope } from "@ziffr/core/actor";
import { formatDate } from "@ziffr/core/format";
import { selectAllScopes, stillOffered } from "@/app/oauth/authorize/consent-choice";
import { SelectAllScopes } from "@/components/select-all-scopes";

/** A workspace the person belongs to; a guest there cannot let an assistant create anything. */
export type MyWorkspace = { id: string; name: string; canCreate: boolean; canInvite?: boolean };
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
const keyOf = (c: AssistantCard) => c.connectionId ?? `key:${c.rows[0]?.keyId}`;

/** The scope boxes of one workspace, with a line saying what the choice allows. */
function ScopeBoxes({ scopes, onChange, canCreate, canInvite }: { scopes: Scope[]; onChange: (s: Scope[]) => void; canCreate: boolean; canInvite: boolean }) {
  const shownScopes = ASSISTANT_SCOPES.filter((s) => (canCreate || !CREATING_SCOPES.includes(s)) && (canInvite || (s !== "people:invite" && s !== "workspace:write")));
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{summary(scopes)}</p>
      {/* As on the consent screen, "Select all" never ticks what reaches other people. */}
      <SelectAllScopes listed={shownScopes} tickable={selectAllScopes(shownScopes, [])} current={scopes} onChange={onChange} className="gap-2 font-medium" hint={selectAllScopes(shownScopes, []).length < shownScopes.length ? "Leaves out what can message others or change things for everyone: tick those on their own." : undefined} />
      {shownScopes.map((s) => (
        <label key={s} className="flex items-start gap-2 py-1 text-sm max-md:min-h-11">
          <NativeCheckbox checked={scopes.includes(s)} onChange={(e) => onChange(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} className="mt-0.5" />
          <span>
            {SCOPE_LABEL[s]}
            {SCOPE_HINT[s] && <span className="block text-xs text-muted-foreground">{SCOPE_HINT[s]}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Change what the assistant may do in one workspace, or take that workspace away from it. */
function RowSheet({ card, row, canCreate, canInvite, onClose }: { card: AssistantCard; row: AssistantRow; canCreate: boolean; canInvite: boolean; onClose: () => void }) {
  const [scopes, setScopes] = useState<Scope[]>(() => stillOffered({ id: row.workspaceId, name: row.workspaceName, canCreate, canInvite }, row.scopes as Scope[]));
  // The core refuses this too: with two or more other Workspaces the person picks the new default first.
  const mustChooseDefault = row.isDefault && card.rows.filter((r) => r.keyId !== row.keyId && !r.ended).length > 1;
  const [pending, start] = useTransition();
  const [forNew, setForNew] = useState<Scope[]>(() => card.newWorkspaceTicks as Scope[]);
  const creates = scopes.includes("workspaces:create");
  const run = (work: () => Promise<unknown>, done: string) => start(async () => {
    try { unwrap(await work()); toast.success(done); onClose(); } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent short>
        <SheetHeader>
          <SheetTitle className="break-words">{row.workspaceName}</SheetTitle>
          <SheetDescription>What {card.name} may do here.</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 p-4 pt-0">
          <ScopeBoxes scopes={scopes} onChange={setScopes} canCreate={canCreate} canInvite={canInvite} />
          {creates && <NewWorkspaceTicks scopes={forNew} onChange={setForNew} />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={pending || !scopes.length || (creates && !forNew.length)} onClick={() => run(() => setAssistantScopes(row.keyId, scopes, creates ? forNew : undefined), "Saved")}>Save</Button>
            {card.rows.length > 1 && !mustChooseDefault && <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => disconnectAssistant(row.keyId), "Removed from this assistant")}>Remove from this assistant</Button>}
          </div>
          {mustChooseDefault && <p className="text-sm text-muted-foreground">Make another Workspace the default to remove this one.</p>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Add one of the person's other workspaces to the assistant, with what it may do there (reading to begin with). */
function AddSheet({ card, choices, onClose }: { card: AssistantCard; choices: MyWorkspace[]; onClose: () => void }) {
  const [id, setId] = useState(choices[0]?.id ?? "");
  const [scopes, setScopes] = useState<Scope[]>(["metrics:read"]);
  const [forNew, setForNew] = useState<Scope[]>(() => card.newWorkspaceTicks as Scope[]);
  const creates = scopes.includes("workspaces:create");
  const [pending, start] = useTransition();
  const chosen = choices.find((w) => w.id === id);
  const add = () => start(async () => {
    try {
      unwrap(await addAssistantWorkspace(card.connectionId ? { connectionId: card.connectionId } : { keyId: card.rows[0].keyId }, id, scopes, creates ? forNew : undefined));
      toast.success(`${chosen?.name ?? "The workspace"} added`); onClose();
    } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent short>
        <SheetHeader>
          <SheetTitle>Add a workspace</SheetTitle>
          <SheetDescription>{card.name} can then work there too, as far as you allow.</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 p-4 pt-0">
          <RadioGroup value={id} onValueChange={(v) => { const w = choices.find((c) => c.id === String(v)); setId(String(v)); if (w) setScopes((s) => s.filter((x) => (w.canCreate || !CREATING_SCOPES.includes(x)) && (w.canInvite || (x !== "people:invite" && x !== "workspace:write")))); }} aria-label="Workspace" className="gap-1">
            {choices.map((w) => (
              <label key={w.id} className="flex min-h-11 items-center gap-2 text-sm">
                <RadioGroupItem value={w.id} />
                <span className="min-w-0 break-words">{w.name}</span>
              </label>
            ))}
          </RadioGroup>
          <ScopeBoxes scopes={scopes} onChange={setScopes} canCreate={chosen?.canCreate ?? false} canInvite={chosen?.canInvite ?? false} />
          {creates && <NewWorkspaceTicks scopes={forNew} onChange={setForNew} />}
          <Button type="button" disabled={pending || !id || !scopes.length || (creates && !forNew.length)} onClick={add}>Add workspace</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Change what the assistant may do in Workspaces it creates from now on. */
function NewSheet({ card, onClose }: { card: AssistantCard; onClose: () => void }) {
  const [scopes, setScopes] = useState<Scope[]>(() => card.newWorkspaceTicks as Scope[]);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    try { unwrap(await setAssistantNewWorkspaceScopes(card.connectionId!, scopes)); toast.success("Saved"); onClose(); } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent short>
        <SheetHeader>
          <SheetTitle>New workspaces</SheetTitle>
          <SheetDescription>For workspaces {card.name} creates from now on. Existing ones do not change.</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 p-4 pt-0">
          <NewWorkspaceTicks scopes={scopes} onChange={setScopes} />
          <Button type="button" disabled={pending || !scopes.length} onClick={save}>Save</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** The person's assistants; the core checks each change again. */
export function Connections({ cards, workspaces, address, guestOnly, noneOpen, first, waiting }: { cards: AssistantCard[]; workspaces: MyWorkspace[]; address: string | null; guestOnly: boolean; noneOpen: boolean; /** May connect for the first Workspace (spec 0134). */ first: boolean; /** Such a connection is listed below. */ waiting: boolean }) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<{ card: AssistantCard; row: AssistantRow } | null>(null);
  const [adding, setAdding] = useState<AssistantCard | null>(null);
  const [forNew, setForNew] = useState<AssistantCard | null>(null);
  const { confirm, dialog } = useConfirm();
  const run = (work: () => Promise<unknown>, done: string) => start(async () => {
    try { unwrap(await work()); toast.success(done); } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  const everywhere = async (c: AssistantCard) => {
    const one = c.rows.length === 1;
    if (!(await confirm({ title: `Disconnect ${c.name}${one ? "" : " everywhere"}?`, description: one ? "It stops working at once. You can connect it again from the assistant." : "It stops working in all its workspaces at once. You can connect it again from the assistant.", confirmLabel: one ? "Disconnect" : "Disconnect everywhere" }))) return;
    run(() => (c.connectionId ? disconnectAssistantEverywhere(c.connectionId) : disconnectAssistant(c.rows[0].keyId)), `${c.name} disconnected`);
  };
  return (
    <section className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Assistants such as Claude.ai that you connected to Ziffr by its address. Each works only in the workspaces you chose, does only what you allowed there, and stops when you disconnect it or when it ends.
        {guestOnly ? " A Guest cannot connect one." : first && address ? <> To connect one that can create your first workspace, add <span className="font-mono text-foreground">{address}</span> as a connector in the assistant. A Nordwind Workspace takes none.</> : noneOpen ? " A Nordwind Workspace takes none: start a workspace of your own to connect one." : address ? <> To connect one, add <span className="font-mono text-foreground">{address}</span> as a connector in the assistant.</> : " This Ziffr does not offer connections to assistants."}
      </p>
      {cards.length === 0 && waiting ? null : cards.length === 0 ? (
        <p className="text-sm text-muted-foreground">No assistant is connected.</p>
      ) : (
        <ul className="space-y-4">
          {cards.map((c) => {
            const addable = workspaces.filter((w) => !c.rows.some((r) => r.workspaceId === w.id));
            return (
              <li key={keyOf(c)} className="min-w-0 rounded-[var(--radius-card)] border border-border p-3 text-sm">
                {/* The name is what the assistant called itself when it registered. */}
                <h2 className="text-[length:var(--text-base)] font-medium break-words">{c.name}</h2>
                <p className="text-muted-foreground">Works until {formatDate(c.expiresOn)}. {c.lastUsedAt ? `Last used ${when(c.lastUsedAt)}.` : "Not used yet."}</p>
                <ul className="mt-2 divide-y divide-border">
                  {c.rows.map((r) => {
                    return (
                      <li key={r.keyId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                        <div className="min-w-0 flex-1 basis-40">
                          <p className="font-medium break-words">{r.workspaceName}</p>
                          <p className="text-muted-foreground">{r.ended ?? summary(r.scopes as Scope[])}</p>
                          {!r.ended && <p className="text-xs text-muted-foreground">{r.lastUsedAt ? `Last used ${when(r.lastUsedAt)}` : "Not used here yet"}</p>}
                        </div>
                        {r.ended ? (
                          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => disconnectAssistant(r.keyId), "Removed")} aria-label={`Remove ${c.name} from ${r.workspaceName}`}>Remove</Button>
                        ) : (
                          <>
                            {c.rows.length > 1 && (r.isDefault
                              ? <Badge variant="secondary">Default</Badge>
                              : c.connectionId && <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => run(() => makeAssistantDefault(c.connectionId!, r.workspaceId), `${r.workspaceName} is now the default`)} aria-label={`Make ${r.workspaceName} the default`}>Make default</Button>)}
                            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setEditing({ card: c, row: r })} aria-label={`Change what ${c.name} may do in ${r.workspaceName}`}>Change</Button>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  {c.newWorkspaceScopes && <Button type="button" variant="outline" disabled={pending} onClick={() => setForNew(c)} aria-label={`Change what ${c.name} may do in workspaces it creates`}>New workspaces</Button>}
                  {addable.length > 0 && <Button type="button" variant="outline" disabled={pending} onClick={() => setAdding(c)}>Add a workspace</Button>}
                  <Button type="button" variant="outline" disabled={pending} onClick={() => everywhere(c)} aria-label={`Disconnect ${c.name}${c.rows.length > 1 ? " everywhere" : ""}`}>{c.rows.length > 1 ? "Disconnect everywhere" : "Disconnect"}</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <RowSheet key={editing.row.keyId} card={editing.card} row={editing.row} canCreate={workspaces.find((w) => w.id === editing.row.workspaceId)?.canCreate ?? false} canInvite={workspaces.find((w) => w.id === editing.row.workspaceId)?.canInvite ?? false} onClose={() => setEditing(null)} />}
      {adding && <AddSheet card={adding} choices={workspaces.filter((w) => !adding.rows.some((r) => r.workspaceId === w.id))} onClose={() => setAdding(null)} />}
      {forNew && <NewSheet card={forNew} onClose={() => setForNew(null)} />}
      {dialog}
    </section>
  );
}
