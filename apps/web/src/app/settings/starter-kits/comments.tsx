"use client";
// The Comments on a Starter Kit's page (spec 0141; GLOSSARY: Comment (on a Starter Kit), Reply, Marketplace): read from
// the Marketplace by Ziffr's server, newest first, 20 at a time. Every word is a stranger's and is shown as plain text,
// with nothing in it made into a link; the one link out goes to the Marketplace's own page, where a person rates,
// comments or reports. Nothing is written from here.
import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { KitComments } from "@ziffr/core/marketplace";
import { readKitComments } from "@/app/pack-actions";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/action-error";

type Shown = Extract<KitComments, { state: "shown" }>;

const day = (at: string) => {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

function Words({ said }: { said: Shown["comments"][number]["replies"][number] }) {
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        <span className="font-medium text-foreground">{said.name}</span>
        {said.byAuthor && <span className="rounded-full border border-input px-2 py-0.5 text-foreground">Publisher</span>}
        <span>{day(said.at)}</span>
      </p>
      <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{said.text}</p>
    </>
  );
}

/** The Comments of one listed Starter Kit; nothing where the Marketplace offers none. */
export function Comments({ packId }: { packId: string }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [state, setState] = useState<"asking" | "none" | "unreachable" | "shown">("asking");
  const [pages, setPages] = useState(0);
  const busy = useRef(false);
  const load = useCallback(async (page: number) => {
    if (busy.current) return;
    busy.current = true;
    // A refusal or a lost connection reads like a Marketplace that does not answer.
    const got: KitComments = await readKitComments(packId, page).then(unwrap).catch(() => ({ state: "unreachable" }));
    busy.current = false;
    if (got.state !== "shown") return setState(got.state);
    setState("shown");
    setPages(page);
    // A Comment written meanwhile moves the pages along: one already shown is not shown again.
    setShown((was) => (page === 1 || !was ? got : { ...got, comments: [...was.comments, ...got.comments.filter((c) => !was.comments.some((w) => w.id === c.id))] }));
  }, [packId]);
  useEffect(() => { void load(1); }, [load]);

  if (state === "none") return null;
  return (
    <section aria-label="Comments" className="space-y-3">
      <h4 className="font-semibold">Comments{shown && shown.total > 0 ? <span className="fig font-normal text-muted-foreground"> {shown.total}</span> : null}</h4>
      {state === "asking" && <p role="status" className="text-muted-foreground">Asking the Marketplace&hellip;</p>}
      {state === "unreachable" && (
        <p role="status" className="flex flex-wrap items-center gap-2 text-muted-foreground">
          The Comments cannot be read at the moment.
          <Button type="button" variant="outline" className="h-11 sm:h-9" onClick={() => void load(pages + 1)}>Try again</Button>
        </p>
      )}
      {shown && !shown.comments.length && <p className="text-muted-foreground">No comments yet.</p>}
      {shown && shown.comments.length > 0 && (
        <ul className="space-y-4">
          {shown.comments.map((c) => (
            <li key={c.id} className="min-w-0">
              <Words said={c} />
              {c.replies.length > 0 && (
                <ul aria-label="Replies" className="mt-3 space-y-3 border-l-2 border-border pl-3">
                  {c.replies.map((r) => <li key={r.id} className="min-w-0"><Words said={r} /></li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {shown?.more && state === "shown" && <Button type="button" variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" onClick={() => void load(pages + 1)}>Show older comments</Button>}
      {shown?.writeAt && (
        <p>
          <a href={shown.writeAt} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 underline underline-offset-4">
            Rate, comment or report on the Marketplace <ExternalLink aria-hidden className="size-3.5" />
          </a>
        </p>
      )}
    </section>
  );
}
