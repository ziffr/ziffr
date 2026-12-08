"use client";
// The Billing Owner's plans inside the Plan and billing page (GLOSSARY: Plan, Billing Owner, Ziffr Cloud; ticket #2302):
// Ziffr Cloud's plan page in a frame. The handover token is fetched when the page is open (so it is in no page source or
// router cache), lives in this component's memory and reaches the frame in the address fragment, which no server sees.
// The frame may run its script and call its own server, nothing else: it cannot navigate this page. It asks, and this
// page goes only to Stripe. If it says nothing in time, a button here opens the full page.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { frameAddress, frameMessage } from "@/lib/plan-embed";

const WAIT_MS = 12_000;
/** Added to the height the frame tells: it can leave out its outer margins, and a few pixels short is a scrollbar. */
const SLACK_PX = 16;

/** `service` is Ziffr Cloud's origin; the page renders this only for who may use the handover, and the route checks again. */
export function PlanEmbed({ service }: { service: string }) {
  const [attempt, setAttempt] = useState(0);
  const [src, setSrc] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  const [height, setHeight] = useState(480);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const again = () => { setSrc(null); setState("loading"); setAttempt((n) => n + 1); };

  useEffect(() => {
    const stop = new AbortController();
    fetch("/settings/size/handover", { method: "POST", body: new URLSearchParams({ to: "size", embed: "1" }), cache: "no-store", redirect: "error", signal: stop.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((j: { src?: unknown }) => {
        const address = frameAddress(j.src, service, document.documentElement.dataset.appearance);
        if (!address) throw new Error("not the service");
        setSrc(address);
      })
      .catch(() => { if (!stop.signal.aborted) setState("failed"); });
    return () => stop.abort();
  }, [attempt, service]);

  useEffect(() => {
    if (state !== "loading") return;
    const timer = setTimeout(() => setState("failed"), WAIT_MS);
    return () => clearTimeout(timer);
  }, [state, attempt]);

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      // Both: the service's origin, and this very frame (not another window of that origin).
      if (e.origin !== service || !frame.current || e.source !== frame.current.contentWindow) return;
      const m = frameMessage(e.data);
      if (!m) return;
      if (m.type === "ready") setState("shown");
      else if (m.type === "height") setHeight(m.height + SLACK_PX);
      else if (m.type === "leave") window.location.assign(m.url);
      else { again(); box.current?.scrollIntoView({ block: "nearest" }); }
    };
    // Coming back with the browser's Back button restores a frame whose link is used up.
    const back = (e: PageTransitionEvent) => { if (e.persisted) again(); };
    window.addEventListener("message", hear);
    window.addEventListener("pageshow", back);
    return () => { window.removeEventListener("message", hear); window.removeEventListener("pageshow", back); };
  }, [service]);

  return (
    <div ref={box} className="min-w-0 scroll-mt-20">
      {state === "loading" && <p role="status" className="text-sm text-muted-foreground">Loading the plans…</p>}
      {state === "failed" ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="min-w-0 text-sm">The plans could not be shown here.</p>
          {/* The same handover form post as the card's buttons; the route checks the person again. */}
          <form method="post" action="/settings/size/handover">
            <input type="hidden" name="to" value="size" />
            <Button type="submit" size="lg" className="min-h-11">Open the plans</Button>
          </form>
          <Button type="button" variant="outline" size="lg" className="min-h-11" onClick={again}>Try again</Button>
        </div>
      ) : src && (
        // Popups so that the terms and the right of withdrawal, linked on the plans page, open in a tab of their own.
        <iframe key={attempt} ref={frame} src={src} title="Plans" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer"
          className={`block w-full border-0 ${state === "shown" ? "" : "opacity-0"}`} style={{ height }} />
      )}
    </div>
  );
}
