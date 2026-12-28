"use client";
// Which Starter Kit cards have come into view (spec 0140), so that their drawings are asked for only then: the
// Marketplace's files are fetched a few at a time and only so often.
import { useCallback, useEffect, useRef, useState } from "react";

/** `watch` goes on the list; every `data-kit` element inside it is noted in `seen` once it comes near the screen.
 * Where the browser cannot tell, every card counts as seen. */
export function useSeen(): { seen: { has: (name: string) => boolean }; watch: (list: HTMLElement | null) => void } {
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [list, setList] = useState<HTMLElement | null>(null);
  const observer = useRef<IntersectionObserver | null>(null);
  const blind = typeof window !== "undefined" && !("IntersectionObserver" in window);
  useEffect(() => {
    if (!list || blind) return;
    const o = new IntersectionObserver((entries) => {
      const names = entries.filter((e) => e.isIntersecting).map((e) => (e.target as HTMLElement).dataset.kit!);
      if (names.length) setSeen((before) => (names.every((n) => before.has(n)) ? before : new Set([...before, ...names])));
    }, { rootMargin: "200px" });
    observer.current = o;
    return () => o.disconnect();
  }, [list, blind]);
  // After every render: cards that a filter or a search brought in are watched too.
  useEffect(() => { list?.querySelectorAll("[data-kit]").forEach((card) => observer.current?.observe(card)); });
  const watch = useCallback((node: HTMLElement | null) => setList(node), []);
  return { seen: blind ? { has: () => true } : seen, watch };
}
