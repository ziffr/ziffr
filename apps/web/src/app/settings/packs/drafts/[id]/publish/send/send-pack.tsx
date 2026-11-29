"use client";
// The Hand-over itself (spec 0073, ticket 9; GLOSSARY: Hand-over, Status Key; docs/reference/marketplace.md): on the
// person's click a window is opened under a new name and the prepared file is posted into it. The window's answer is
// taken only from that window, from the Marketplace's origin, in the contract's shape and with this Hand-over's nonce;
// its Status Key goes straight to the server. Nothing is listened for once the window is closed. A Marketplace that
// refuses a file sends no message, so this tab says what a problem in the window means, and notices a window closed
// without an answer.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { handOverFields, isHandOverOrigin, newToken, readStatusKeyMessage } from "@ziffr/pack/marketplace-publish";
import { keepDraftStatusKey, prepareDraftHandOver } from "@/app/pack-draft-actions";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";

const never = () => () => undefined;

/** The Publish button of the tab a draft is handed over from. */
export function SendPack({ id }: { id: string }) {
  // Whether the Marketplace takes a Hand-over from this address; known only in the browser.
  const sendable = useSyncExternalStore(never, () => isHandOverOrigin(window.location.origin), () => true);
  const [at, setAt] = useState<"ready" | "preparing" | "open" | "closed" | "kept">("ready");
  const [problem, setProblem] = useState<string | null>(null);
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);

  const send = async () => {
    stop.current();
    setProblem(null);
    // Opened without an opener already; this makes sure of it before another site gets a window from here.
    window.opener = null;
    const name = `ziffr-publish-${newToken()}`;
    // Opened at once, while the browser still counts the click.
    const marketplaceWindow = window.open("", name, "popup,width=720,height=800");
    if (!marketplaceWindow) return setProblem("Your browser blocked the window. Allow pop-ups for this site, then press Publish again.");
    setAt("preparing");
    try {
      const prepared = unwrap(await prepareDraftHandOver(id));
      // Closed while the file was prepared: posting now would open another window, whose answer nobody listens for.
      if (marketplaceWindow.closed) return setAt("ready");
      const fields = handOverFields(prepared.file, window.location.origin, prepared.nonce);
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
          } catch (e) {
            setProblem(shown(e));
          }
        });
      };
      window.addEventListener("message", heard);
      const watch = window.setInterval(() => {
        if (!marketplaceWindow.closed) return;
        stop.current();
        setAt((now) => (now !== "open" ? now : answered ? "ready" : "closed"));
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
    return <p className="max-w-2xl text-sm">This Ziffr is reached over plain http, so it cannot hand a Pack to the Marketplace. Download the draft’s file from My Packs and upload it on the Marketplace.</p>;
  }
  return (
    <div className="max-w-2xl space-y-3 text-sm">
      <p>The Marketplace opens in a window of its own. Read what arrived there and confirm it with your code. Leave this tab open until it says here that your file arrived.</p>
      <Button onClick={send} disabled={at === "preparing"}>{at === "preparing" ? "Preparing the file" : at === "ready" ? "Publish" : "Publish again"}</Button>
      <p role="status">
        {at === "open" && "Waiting for the Marketplace to take the file. If its window shows a problem, the file was not taken. Close that window, put right what it names, then press Publish again."}
        {at === "closed" && "The Marketplace window was closed before it took the file, so nothing was handed over. If it showed a problem, put that right first. Then press Publish again."}
        {at === "kept" && "The Marketplace has your file. Finish in its window. My Packs shows where it stands, and you can close this tab afterwards."}
      </p>
      {problem && <p role="alert" className="[overflow-wrap:anywhere]">{problem}</p>}
    </div>
  );
}
