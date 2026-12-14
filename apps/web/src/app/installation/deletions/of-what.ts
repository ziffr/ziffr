// The "Of" column words of the Deletions list (GLOSSARY: Workspace Deletion Request); apart from list.tsx so a test can import it.
import type { WaitingDeletion } from "@ziffr/core/installation-deletions";

/** The "Of" words: an account, an account with its Workspaces (a count, the core sends no names), or a Workspace. */
export function ofWhat(r: Pick<WaitingDeletion, "kind" | "mode" | "workspaces">): string {
  if (r.kind !== "person") return "Workspace";
  const n = r.workspaces ?? 0;
  if (r.mode !== "account_and_workspaces") return "Account";
  return `Account and ${n} ${n === 1 ? "Workspace" : "Workspaces"}`;
}
