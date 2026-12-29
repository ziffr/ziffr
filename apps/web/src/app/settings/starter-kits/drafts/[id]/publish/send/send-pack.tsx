"use client";
// The Hand-over itself (spec 0073, ticket 9; GLOSSARY: Hand-over, Status Key; docs/reference/marketplace.md): on the
// person's click a window is opened under a new name and the prepared file is posted into it. The window's answer is
// taken only from that window, from the Marketplace's origin, in the contract's shape and with this Hand-over's nonce;
// its Status Key goes straight to the server. Nothing is listened for once the window is closed. A Marketplace that
// refuses a file sends no message, so this tab says what a problem in the window means, and notices a window closed
// without an answer. Once the key is kept, the tab asks the server where the file stands and says each end apart.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { handOverFields, isHandOverOrigin, newToken, readStatusKeyMessage } from "@ziffr/pack/marketplace-publish";
import type { PackDraftStatus } from "@ziffr/core/pack-draft-status";
import { FlowList, type Flow } from "@/app/kit-offers/flow-list";
import { checkDraftFlows, checkDraftStatus, keepDraftStatusKey, prepareDraftHandOver } from "@/app/pack-draft-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { shown, unwrap } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { LONG_BUTTON, stepPath } from "../../../../draft-steps";
import { PublishDetails } from "../../../../publish-state";
import { PublishSteps } from "../../../../publish-steps";
import { sendSays, type SendAt } from "../../../../publish-words";

const never = () => () => undefined;

/** The most all chosen files may weigh before they are read; the server holds the real limits. */
const FLOW_BYTES = 2 * 1024 * 1024;
type Attached = { texts: Record<string, string>; shown: Flow[] };

/** How often the server is asked while the answer can still change, in milliseconds (it asks the Marketplace at most
 * every 15 seconds), and how many times: about an hour, after which an unconfirmed file is dropped. */
const ASK_EVERY = 16_000;
const ASK_TIMES = 230;
/** The states whose words say something the tab's own do not. */
const WITH_DETAILS: PackDraftStatus["state"][] = ["held", "refused", "waiting-for-release", "published"];

/** The button of the tab a draft is handed over from, and what happened afterwards. */
export function SendPack({ id, update = false }: { id: string; /** A version is listed already, so this one may say What's New. */ update?: boolean }) {
  const [whatsNew, setWhatsNew] = useState("");
  const [attached, setAttached] = useState<Attached | null>(null);
  const [flowsProblem, setFlowsProblem] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // Whether the Marketplace takes a Hand-over from this address; known only in the browser.
  const sendable = useSyncExternalStore(never, () => isHandOverOrigin(window.location.origin), () => true);
  const [at, setAt] = useState<SendAt>("ready");
  const [problem, setProblem] = useState<string | null>(null);
  const [windowClosed, setWindowClosed] = useState(false);
  const [status, setStatus] = useState<PackDraftStatus | null>(null);
  const [unasked, setUnasked] = useState<string | null>(null);
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);
  // Counts the Hand-overs of this tab, so that an answer about an earlier one is dropped.
  const turn = useRef(0);

  const check = useCallback(async () => {
    const mine = turn.current;
    try {
      const now = unwrap(await checkDraftStatus(id));
      if (turn.current !== mine) return;
      setStatus(now);
      setUnasked(null);
    } catch (e) {
      if (turn.current === mine) setUnasked(shown(e));
    }
  }, [id]);
  const waiting = at === "kept" && (!status || status.state === "waiting-for-person" || status.state === "waiting-for-signer");
  useEffect(() => {
    if (!waiting) return;
    let asked = 0;
    const timer = window.setInterval(() => {
      if (++asked > ASK_TIMES) return window.clearInterval(timer);
      void check();
    }, ASK_EVERY);
    return () => window.clearInterval(timer);
  }, [waiting, check]);

  // Read here, checked on the server: what a browser says about a file is not taken on trust.
  const attach = async (files: File[]) => {
    setAttached(null);
    setFlowsProblem(null);
    if (!files.length) return;
    if (files.length > 30 || files.reduce((n, f) => n + f.size, 0) > FLOW_BYTES) return setFlowsProblem("Choose at most 30 flows with 2 MB together.");
    setChecking(true);
    try {
      const texts = Object.fromEntries(await Promise.all(files.map(async (f) => [f.name, await f.text()] as const)));
      setAttached({ texts, shown: unwrap(await checkDraftFlows(id, texts)) });
    } catch (e) {
      setFlowsProblem(shown(e));
    } finally {
      setChecking(false);
    }
  };

  const send = async () => {
    stop.current();
    setProblem(null);
    // Opened without an opener already; this makes sure of it before another site gets a window from here.
    window.opener = null;
    const name = `ziffr-publish-${newToken()}`;
    // Opened at once, while the browser still counts the click.
    const marketplaceWindow = window.open("", name, "popup,width=720,height=800");
    if (!marketplaceWindow) return setProblem("Your browser blocked the window. Allow pop-ups for this site, then press the button again.");
    turn.current += 1;
    setWindowClosed(false);
    setStatus(null);
    setUnasked(null);
    setAt("preparing");
    try {
      const prepared = unwrap(await prepareDraftHandOver(id, update ? whatsNew : undefined, attached?.texts));
      // Closed while the file was prepared: posting now would open another window, whose answer nobody listens for.
      if (marketplaceWindow.closed) return setAt("ready");
      const fields = handOverFields(prepared.file, window.location.origin, prepared.nonce, prepared.flows);
      if (!fields.ok) throw new Error(fields.problems[0].message);
      const expected = { marketplace: new URL(prepared.address).origin, window: marketplaceWindow, nonce: prepared.nonce };
      // Whether the window ever answered: one closed without an answer is said to be.
      let answered = false;
      // One after the other, so that the latest answer is the one kept.
      let keeping: Promise<void> = Promise.resolve();
      const heard = (event: MessageEvent) => {
        const statusKey = readStatusKeyMessage({ origin: event.origin, source: event.source, data: event.data }, expected);
        if (!statusKey) return;
        answered = true;
        keeping = keeping.then(async () => {
          try {
            unwrap(await keepDraftStatusKey(id, prepared.nonce, statusKey));
            setProblem(null);
            setAt("kept");
            void check();
          } catch (e) {
            setProblem(shown(e));
          }
        });
      };
      window.addEventListener("message", heard);
      const watch = window.setInterval(() => {
        if (!marketplaceWindow.closed) return;
        stop.current();
        setWindowClosed(true);
        setAt((now) => (now !== "open" ? now : answered ? "ready" : "closed"));
        if (answered) void keeping.then(check);
      }, 500);
      stop.current = () => {
        window.clearInterval(watch);
        window.removeEventListener("message", heard);
      };
      const form = document.createElement("form");
      form.method = "post";
      form.action = prepared.address;
      form.target = name;
      for (const [field, value] of Object.entries(fields.value)) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = field;
        input.value = String(value);
        form.append(input);
      }
      document.body.append(form);
      form.submit();
      form.remove();
      setAt("open");
    } catch (e) {
      marketplaceWindow.close();
      setAt("ready");
      setProblem(shown(e));
    }
  };

  if (!sendable) {
    return (
      <div className="max-w-2xl space-y-3 text-sm">
        <p>This Ziffr is reached over plain http, so it cannot hand a Starter Kit to the Marketplace. Download the draft’s file from My Starter Kits and upload it on the Marketplace.</p>
        <Link href="/developer-tools/packs" className={cn(buttonVariants(), LONG_BUTTON)}>Go to My Starter Kits to download the file</Link>
      </div>
    );
  }
  const says = sendSays(at, windowClosed, status?.state ?? null);
  const again = at !== "ready" && at !== "preparing";
  return (
    <div className="max-w-2xl space-y-4 text-sm [overflow-wrap:anywhere]">
      <p>Ziffr uses this extra tab so that the Marketplace can never reach the tab you work in.</p>
      <div role="status" className="space-y-2">
        {says.title && (
          <div className="space-y-2 rounded-[var(--radius-control)] border border-border p-3">
            <h3 className="font-medium">{says.title}</h3>
            {says.text && <p>{says.text}</p>}
            {status && WITH_DETAILS.includes(status.state) && <PublishDetails status={status} />}
            {unasked && <p>Ziffr could not ask the Marketplace where it stands: {unasked} My Starter Kits shows it later.</p>}
          </div>
        )}
      </div>
      {problem && <p role="alert" className="font-medium text-destructive">{problem}</p>}
      {says.button ? (
        <div className="space-y-2">
          {update && (
            <div className="space-y-1">
              <label htmlFor="whats-new" className="block font-medium">What’s new in this version (optional)</label>
              <Textarea id="whats-new" value={whatsNew} onChange={(e) => setWhatsNew(e.target.value)} maxLength={500} rows={3} disabled={at === "preparing"} className="text-base md:text-sm" />
              <p className="text-muted-foreground">A short note helps people decide to update. They see it before they accept. Plain text, no web addresses. A version with a note needs Ziffr 0.56 or later.</p>
            </div>
          )}
          <div className="space-y-2">
            <label htmlFor="flows" className="block font-medium">Automation flows for n8n (optional)</label>
            <input id="flows" type="file" multiple accept="application/json,.json" disabled={at === "preparing" || checking} onChange={(e) => void attach([...(e.target.files ?? [])])} className="block w-full min-w-0 text-base file:mr-3 file:min-h-11 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:font-medium file:text-foreground md:text-sm" />
            <p className="text-muted-foreground">The files from the flows folder of your Kit Folder. They are published with this version only, so choose them again for each update. A version with flows needs Ziffr 0.59 or later.</p>
            <div role="status" className="space-y-2">
              {checking && <p>Checking the flows</p>}
              {flowsProblem && <p className="font-medium text-destructive">{flowsProblem} Choose the files again, or none.</p>}
              {attached && <><p className="font-medium">{attached.shown.length === 1 ? "One flow goes" : `${attached.shown.length} flows go`} with this version. This is what people see before they accept:</p><FlowList flows={attached.shown} /></>}
            </div>
          </div>
          <Button onClick={send} disabled={at === "preparing" || checking || flowsProblem !== null} className={LONG_BUTTON}>{at === "preparing" ? "Preparing the file" : again ? "Open the Marketplace window again" : "Open the Marketplace window"}</Button>
          <p className="text-muted-foreground">No window appeared? Your browser may have blocked it. Allow pop-ups for this site, then press the button again.</p>
        </div>
      ) : (
        status && status.state !== "waiting-for-person" && <Link href={stepPath(id, 5)} className={cn(buttonVariants({ variant: "outline" }), LONG_BUTTON)}>Back to step 5: Publish</Link>
      )}
      {(at === "ready" || at === "preparing") && (
        <>
          <p>Keep both windows open until this tab says what happened.</p>
          <PublishSteps />
        </>
      )}
    </div>
  );
}
