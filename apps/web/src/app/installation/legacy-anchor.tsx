"use client";
// The old Settings page's anchors (`/installation#mail`, spec 0084 ticket B1; GLOSSARY: Installation Settings): a
// browser never sends the part after `#` to the server, so the Overview sends a visitor with one to the page that now
// holds that section. `targets` comes from the server: section id to path.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Sends a visitor who arrived with an old section anchor to the page that holds it; shows nothing. */
export function LegacyAnchor({ targets }: { targets: Record<string, string> }) {
  const router = useRouter();
  useEffect(() => {
    const id = window.location.hash.slice(1);
    // Own property only: an anchor such as `constructor` must not find anything.
    if (id && Object.prototype.hasOwnProperty.call(targets, id)) router.replace(targets[id]);
  }, [router, targets]);
  return null;
}
