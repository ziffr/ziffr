"use client";
// The form of an Action link's page (spec 0085, GLOSSARY: Action link): a Question takes a typed answer; an Approval is
// approved only after a second, deliberate step ("Yes, approve") and sent back only with a typed comment. Nothing is
// chosen at the start, so a scanner or a stray tap decides nothing.
import { useEffect, useRef, useState, useTransition } from "react";
import { actOnLink, openLink } from "./action-link-actions";
import { FormBones } from "@/components/skeleton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ActionLinkView, OpenedActionLink } from "@ziffr/core/action-links";

type Step = "choose" | "confirm" | "send_back" | "done";

/** The words when a link does not open, alike for every reason. It links out with no Referer. */
function Gone({ limited = false }: { limited?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-xl font-semibold">{limited ? "Too many tries" : "This link no longer works"}</h1>
      <p className="text-sm text-muted-foreground">{limited ? "Wait a minute and open the link again." : "Sign in to see what is waiting."}</p>
      <a href="/login" rel="noreferrer" referrerPolicy="no-referrer" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base font-medium">Sign in</a>
    </div>
  );
}

/** The page's content: reads the code from the fragment (a browser never sends it to a server), asks for the item by a
 * post and shows it. A page without a code shows the words of a link that does not work. */
export function ActLink() {
  const [opened, setOpened] = useState<OpenedActionLink | "loading">("loading");
  const [code, setCode] = useState("");
  const started = useRef(false);
  useEffect(() => {
    // Once only (a development re-run would find the hash already cleared).
    if (started.current) return;
    started.current = true;
    const c = window.location.hash.replace(/^#/, "");
    // Clear the code from the address at once, on every path, so it stays out of history, a shared screen and a
    // copied address. It lives only in this state: a reload shows "This link no longer works"; the person opens the
    // link from the mail again.
    window.history.replaceState(null, "", "/act");
    setCode(c);
    if (!c) { setOpened({ status: "gone" }); return; }
    openLink(c).then(setOpened, () => setOpened({ status: "gone" }));
  }, []);
  if (opened === "loading") return <FormBones label="Loading" />;
  if (opened.status !== "ok") return <Gone limited={opened.status === "limited"} />;
  return <ActForm code={code} token={opened.token} view={opened.view} />;
}

/** The item and what may be done with it. */
function ActForm({ code, token, view }: { code: string; token: string; view: ActionLinkView }) {
  const [step, setStep] = useState<Step>("choose");
  const [text, setText] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = (act: Parameters<typeof actOnLink>[2]) => start(async () => {
    const r = await actOnLink(code, token, act);
    if (r.status === "done") { setSaid(r.message); setStep("done"); }
    else if (r.status === "refused") setSaid(r.message);
    else setSaid(r.status === "limited" ? "Too many tries. Wait a minute and try again." : "This link no longer works. Sign in to see what is waiting.");
  });

  if (step === "done") {
    return <div role="status"><h1 className="text-xl font-semibold">{said}</h1><p className="mt-2 text-sm text-muted-foreground">You can close this tab.</p></div>;
  }
  const big = "h-12 w-full text-base";
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{view.asker} asks {view.person} about {view.metricName}</p>
      <h1 className="text-xl font-semibold break-words">{view.text}</h1>
      {view.kind === "question" ? (
        <>
          <label className="text-sm font-medium" htmlFor="answer">Your answer</label>
          <Textarea id="answer" value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} rows={4} />
          <Button size="lg" className={big} disabled={pending || !text.trim()} onClick={() => send({ kind: "answer", text })}>Send answer</Button>
        </>
      ) : step === "choose" ? (
        <div className="flex flex-col gap-3">
          <Button size="lg" className={big} onClick={() => { setSaid(null); setStep("confirm"); }}>Approve</Button>
          <Button size="lg" variant="outline" className={big} onClick={() => { setSaid(null); setStep("send_back"); }}>Send back</Button>
        </div>
      ) : step === "confirm" ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm">Approve this value for {view.metricName}?</p>
          <Button size="lg" className={big} disabled={pending} onClick={() => send({ kind: "approve" })}>Yes, approve</Button>
          <Button size="lg" variant="outline" className={big} disabled={pending} onClick={() => setStep("choose")}>Back</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="text-sm font-medium" htmlFor="why">What should be checked?</label>
          <Textarea id="why" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={4} />
          <Button size="lg" className={big} disabled={pending || !text.trim()} onClick={() => send({ kind: "send_back", comment: text })}>Send back</Button>
          <Button size="lg" variant="outline" className={big} disabled={pending} onClick={() => setStep("choose")}>Back</Button>
        </div>
      )}
      {said && <p role="alert" className="text-sm text-destructive">{said}</p>}
      <a href="/login" rel="noreferrer" referrerPolicy="no-referrer" className="text-center text-sm text-muted-foreground underline">Sign in to see more</a>
    </div>
  );
}
