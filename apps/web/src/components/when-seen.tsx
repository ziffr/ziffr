"use client";
// Draws a heavy part (a chart) only once it is near the screen (GLOSSARY: Dashboard): until then the same-sized skeleton
// stands in, so the page paints its frame at once, nothing shifts when the chart arrives, and the work of drawing every
// chart does not block the first taps on a phone. Printing draws everything. Nothing here decides what may be seen.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

/** Shows `fallback` until the box is within 300 px of the screen (or the page is printed), then `children`, for good. */
export function WhenSeen({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen) return;
    const el = box.current;
    // No observer (an old browser, a test): draw at once, as before.
    if (!el || typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const show = () => setSeen(true);
    // Printing draws every chart now (flushed before the page is laid out); the chart code was fetched when the page was idle.
    const printNow = () => flushSync(show);
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) show(); }, { rootMargin: "300px" });
    watch.observe(el);
    window.addEventListener("beforeprint", printNow);
    return () => { watch.disconnect(); window.removeEventListener("beforeprint", printNow); };
  }, [seen]);
  return seen ? <>{children}</> : <div ref={box} className="h-full">{fallback}</div>;
}
