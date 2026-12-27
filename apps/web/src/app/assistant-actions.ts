"use server";
// Connected assistants (spec 0023 and 0089, GLOSSARY: Access Key, Assistant Connection): thin calls into the core
// (@ziffr/core/assistant-connections),
// and what they did after a yes (@ziffr/core/assistant-held). Every action is the signed-in person's own: the core refuses any Actor that holds a
// key and checks again that each key, connection and Workspace is theirs, so an assistant has no route to widen a grant
// or add a Workspace. What comes from the browser is only an id or a list of scope names, checked in the core.
import { revalidatePath } from "next/cache";
import { addWorkspaceToConnection, disconnectEverywhere, disconnectMine, setConnectionDefault, setConnectionWorkspaceScopes, setNewWorkspaceScopes } from "@ziffr/core/assistant-connections";
import { thisWasNotMe, undoAssistantAction } from "@ziffr/core/assistant-held";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";

const refresh = () => { revalidatePath("/settings/assistants"); revalidatePath("/settings/keys"); };
/** A list of at most 25 scope names from the browser; the core checks which are allowed. */
const names = (scopes: unknown): string[] => (Array.isArray(scopes) ? scopes.slice(0, 25).map(String) : []);

/** Takes one workspace away from an assistant, or disconnects a one-workspace one: its key ends there only. */
export async function disconnectAssistant(id: number) {
  return attempt(async () => {
    await disconnectMine(await currentActor(), Number(id));
    refresh();
  });
}

/** Disconnects an assistant everywhere: every workspace, every token. */
export async function disconnectAssistantEverywhere(connectionId: string) {
  return attempt(async () => {
    await disconnectEverywhere(await currentActor(), String(connectionId));
    refresh();
  });
}

/** Changes what an assistant may do in one workspace of the person's own. */
export async function setAssistantScopes(keyId: number, scopes: string[], newScopes?: string[]) {
  return attempt(async () => {
    await setConnectionWorkspaceScopes(await currentActor(), Number(keyId), names(scopes), newScopes === undefined ? undefined : names(newScopes));
    refresh();
  });
}

/** Changes what an assistant gets in Workspaces it creates from now on. */
export async function setAssistantNewWorkspaceScopes(connectionId: string, scopes: string[]) {
  return attempt(async () => {
    await setNewWorkspaceScopes(await currentActor(), String(connectionId), names(scopes));
    refresh();
  });
}

/** Makes one workspace the one an assistant reads from when it names none. */
export async function makeAssistantDefault(connectionId: string, workspaceId: string) {
  return attempt(async () => {
    await setConnectionDefault(await currentActor(), String(connectionId), String(workspaceId));
    refresh();
  });
}

/** Adds one of the person's workspaces to an assistant: `to` is its connection, or the key of one made before
 * connections had several workspaces, which the core wraps in one first. */
export async function addAssistantWorkspace(to: { connectionId: string } | { keyId: number }, workspaceId: string, scopes: string[], newScopes?: string[]) {
  return attempt(async () => {
    const target = "connectionId" in to ? { connectionId: String(to.connectionId) } : { keyId: Number(to.keyId) };
    await addWorkspaceToConnection(await currentActor(), target, String(workspaceId), names(scopes), newScopes === undefined ? undefined : names(newScopes));
    refresh();
  });
}

/** Stops a held change, or takes back a done one, from the person's own list. */
export async function undoAssistantChange(id: string) {
  return attempt(async () => {
    const done = await undoAssistantAction(await currentActor(), String(id));
    refresh();
    return { outcome: done.outcome, words: done.words, kept: done.kept, joined: Boolean(done.joined) };
  });
}

/** "This was not me": stops and undoes what that connection did and takes away its permission to act after a yes. */
export async function assistantWasNotMe(id: string) {
  return attempt(async () => {
    const counts = await thisWasNotMe(await currentActor(), String(id));
    refresh();
    return counts;
  });
}
