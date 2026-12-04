"use client";
// The pressed look of a row link (GLOSSARY: Home): inside a `Link`, it shades the row in the same frame as the tap, before
// the server answers. Draws nothing else and carries no data.
import { useLinkStatus } from "next/link";

/** Put inside a `Link` whose row is `relative`: shades the whole row while the page it opens loads. */
export function LinkPressed() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="pointer-events-none absolute inset-0 bg-foreground/5" /> : null;
}
