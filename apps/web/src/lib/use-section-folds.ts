"use client";
// Which Sections are folded on the screen in front of this person (GLOSSARY: Section). It starts as the Section is set and changes only here: a reader's folding is never stored.
// Paper hides nothing, so while the page prints every Section stands open.
import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { isSection } from "@ziffr/core/section-rules";
import type { Widget } from "@ziffr/core/types";

/** The ids of the folded Sections, a way to turn one over, and whether the page is being printed. */
export function useSectionFolds(widgets: readonly Pick<Widget, "id" | "template" | "settings">[]): { folded: ReadonlySet<string>; toggle: (id: number) => void; printing: boolean } {
  const [turned, setTurned] = useState<Record<string, boolean>>({});
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    // The browser takes its picture as soon as the listener returns, so the cards must stand there by then.
    // Twice: the grid takes in the cards that come back in an effect of its own, which the second one completes.
    const before = () => { flushSync(() => setPrinting(true)); flushSync(() => {}); };
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);
  const folded = useMemo(() => new Set(printing ? [] : widgets.filter((w) => isSection(w) && (turned[String(w.id)] ?? w.settings?.sectionFolded === true)).map((w) => String(w.id))), [widgets, turned, printing]);
  return { folded, printing, toggle: (id) => setTurned((t) => ({ ...t, [String(id)]: !folded.has(String(id)) })) };
}
