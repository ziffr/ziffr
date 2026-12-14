// A Workspace's limit in words (spec 0029; GLOSSARY: Workspace Limit). A plain module on purpose: the Installation
// Admin's Workspace page is a server page and cannot call a function that lives in a "use client" file.
import type { WorkspaceLimitRow } from "@ziffr/core/workspace-limits-admin";

const n = (x: number) => x.toLocaleString("en-US");

/** "50 (Small)", "No limit", with whether it is the Workspace's own or the default. */
export function limitWords(r: WorkspaceLimitRow): string {
  const value = r.limit === null ? "No limit" : `${n(r.limit)}${r.label ? ` (${r.label})` : ""}`;
  return r.own ? value : `${value}, the default`;
}
