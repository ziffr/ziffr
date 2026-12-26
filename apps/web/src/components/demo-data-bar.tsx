// The line on every page while a Workspace holds Demo Data (GLOSSARY: Demo Data, Made-up Value; spec 0005 of Partner
// Kits): made-up numbers are never read as real ones. Every member sees it; the way to remove them is the Owner's.
import Link from "next/link";
import type { Actor } from "@ziffr/core/actor";
import { holdsDemoData } from "@ziffr/core/kit-demo-data";

/** The banner, or nothing. */
export async function DemoDataBar({ actor }: { actor: Actor }) {
  if (!(await holdsDemoData(actor))) return null;
  return (
    <p role="status" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 text-xs text-[var(--foreground)] sm:px-6">
      <span>This Workspace holds demo data. Some numbers here are made up, not real. Nothing is sent meanwhile.</span>
      {actor.role === "owner" && !actor.key && (
        <Link href="/settings/workspace#demo-data" className="underline underline-offset-2 hover:text-foreground max-md:-my-3 max-md:inline-flex max-md:min-h-11 max-md:items-center">Remove it</Link>
      )}
    </p>
  );
}

/** The line over numbers that are made up, where the banner of every page is not there or may be gone: View Links and Snapshots. */
export const madeUpLine = (
  <p role="status" className="shrink-0 border-b border-[var(--border)] bg-[var(--muted)] px-4 py-2 text-center text-sm font-semibold text-[var(--foreground)]">Demo data: some numbers here are made up, not real.</p>
);
