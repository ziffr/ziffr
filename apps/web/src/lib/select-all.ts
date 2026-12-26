// The "Select all" box over a list of permissions (GLOSSARY: Access Key, Assistant Connection): what it shows and what a
// press on it ticks. Display only; the core checks every scope again.
import type { Scope } from "@ziffr/core/actor";

/** The permissions that go with nothing else: fetching a Scheduled Export (spec 0132) and offering Starter Kits (spec 0005). */
export const ALONE: Scope[] = ["exports:read", "kits:offer"];

/** Ticked when everything it can tick is, partly ticked when only some of the list is, empty otherwise. */
export function selectAllState(listed: Scope[], tickable: Scope[], current: Scope[]): { checked: boolean; indeterminate: boolean } {
  const checked = tickable.length > 0 && tickable.every((s) => current.includes(s));
  return { checked, indeterminate: !checked && listed.some((s) => current.includes(s)) };
}

/** A ticked box clears the whole list; any other ticks what it can. What it cannot tick and lies outside it stays as it was,
 * except a permission that goes with nothing else (`ALONE`). */
export function selectAllToggled(listed: Scope[], tickable: Scope[], current: Scope[]): Scope[] {
  if (selectAllState(listed, tickable, current).checked) return current.filter((s) => !listed.includes(s));
  return [...current.filter((s) => !tickable.includes(s) && !ALONE.includes(s)), ...tickable];
}
