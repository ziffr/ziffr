// The name being typed for a Workspace that does not exist yet (spec 0093; GLOSSARY: First Steps, Workspace): First
// Steps says it, and the app frame shows it where the Workspace's name will stand. It stays in this browser.
import { useSyncExternalStore } from "react";

let name = "";
const listeners = new Set<() => void>();

/** Says what the name reads now. */
export function setNewWorkspaceName(next: string): void {
  name = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The name as typed so far; empty before anything was typed. */
export function useNewWorkspaceName(): string {
  return useSyncExternalStore(subscribe, () => name, () => "").trim();
}
