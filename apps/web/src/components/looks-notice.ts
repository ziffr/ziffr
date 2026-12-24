"use client";
// The notice for App Looks an install left out (spec 0121; GLOSSARY: App Look, Starter Kit): named with the reason, as
// the Preview does. Kept for the next page where the install is followed by a whole page load.
import { toast } from "sonner";

export type LooksLeftOut = { name: string; reason: string }[];
const KEPT = "ziffr.looks-left-out";

/** Says which App Looks were not added; nothing when all were. */
export function noticeLooks(lost: LooksLeftOut | undefined): void {
  if (!lost?.length) return;
  toast.warning("Some App Looks were not added", { description: lost.map((l) => `${l.name}: ${l.reason}.`).join(" "), duration: 30_000 });
}

/** Keeps the notice over a whole page load. */
export function keepLooksNotice(lost: LooksLeftOut): void {
  if (lost.length) sessionStorage.setItem(KEPT, JSON.stringify(lost));
}

/** Shows the notice kept before this page was loaded, once. */
export function showKeptLooksNotice(): void {
  const kept = sessionStorage.getItem(KEPT);
  if (!kept) return;
  sessionStorage.removeItem(KEPT);
  noticeLooks(JSON.parse(kept) as LooksLeftOut);
}
