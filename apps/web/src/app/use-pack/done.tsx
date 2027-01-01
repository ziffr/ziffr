"use client";
// The end of a guided Pack set-up (spec 0068; GLOSSARY: Pack, Submitter, Prompt, Outbox, Automation Template): who is
// asked and from when, what is still missing, and the ways to what was made. It shows only what the server answered to
// this Owner or Admin about what they just made.
import { useState } from "react";
import { ScreenHeading } from "@/app/first-steps/parts";
import { PHONE_ACTIONS, PHONE_TEXT_LINK } from "@/app/setup/phone";
import { FillFromN8n } from "@/components/fill-from-n8n";
import { FillFromZapier } from "@/components/fill-from-zapier";
import { FullLoadLink } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatDate } from "@ziffr/core/format";
import type { PackAskResult } from "@ziffr/core/pack-after-ask";
import type { PackStartResult } from "@ziffr/core/pack-start";
import type { StartDeclarations } from "@ziffr/core/pack-start-steps";
import { isActionError, type ActionError } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { NextSteps, type StepActions } from "./next-steps";
import { InvitePanel, type InviteActions } from "./invite";
import { Lines, NOTE } from "./parts";
import { namesWords } from "./providers";
import { afterHref, FIRST_STEPS_DONE, FIRST_STEPS_FINISH } from "./paths";

type Props = {
  result: PackStartResult;
  declarations: StartDeclarations;
  /** The Feeds a template download may send through. */
  feeds: { id: string; name: string }[];
  /** Someone who is not in Ziffr yet was added. */
  addedPeople: boolean;
  /** The first number and the invitations; without them (as in "Try it") the screen only says what waits. */
  invites?: InviteActions;
  /** The Pack author's steps to finish outside Ziffr; without them (as in "Try it") none show. */
  steps?: StepActions;
  /** What became of "Set up and ask": waiting for the server, its answer or its refusal; null when nobody was to be asked. */
  asked?: PackAskResult | ActionError | "pending" | null;
  /** Whether the set-up began in First Steps, which then goes on. */
  firstSteps?: boolean;
  /** The Starter Kit brought a flow for n8n, which is connected on Kit offers. */
  hasFlows?: boolean;
  /** Notes that the Owner leaves First Steps on purpose, so that Home does not lead them back. */
  later?: () => Promise<unknown>;
};

const count = (n: number) => `${n} ${n === 1 ? "number" : "numbers"}`;
const OPEN = cn(buttonVariants({ variant: "default" }), "h-11 w-full sm:h-9 sm:w-auto sm:px-6");
const ALSO = cn(buttonVariants({ variant: "outline" }), "h-11 w-full sm:h-9 sm:w-auto");

/** One line for each person asked: how many numbers, and from when. */
const askedLines = (result: Pick<PackStartResult, "asked">) => result.asked.map((a) => {
  const who = a.you ? "You" : a.name;
  const when = a.from ? `asked from ${formatDate(a.from)}` : "nothing asks by itself";
  return `${who}: ${count(a.metrics.length)}, ${when}.`;
});

/** What "Set up and ask" came to, one line each: who was asked and what became of the test copy. Ziffr's own words only. */
function askedNow(r: PackAskResult): string[] {
  const lines = r.asked.map((a) => {
    if (a.state === "asked") return `${a.name} was asked just now.`;
    if (a.state === "already") return `${a.name} was asked a moment ago.`;
    if (a.state === "stopped") return `${a.name} stopped requests by this way, so nothing was sent.${a.note ? ` ${a.note}` : ""}`;
    return `${a.name} could not be reached: the request waits in the Outbox.${a.note ? ` ${a.note}` : ""}`;
  });
  if (r.test) {
    if (r.test.state === "sent") lines.push("You also got a test copy.");
    else if (r.test.state === "queued") lines.push("Your test copy is on its way.");
    else lines.push(`Your test copy was not sent.${r.test.note ? ` ${r.test.note}` : ""}`);
  }
  if (!r.asked.length && r.why) lines.unshift(r.why);
  return lines;
}

/** What was made, who is asked, what is missing. */
export function DoneScreen({ result, declarations, feeds, addedPeople, invites, steps, asked = null, firstSteps = false, later, hasFlows }: Props) {
  const [recorded, setRecorded] = useState(false);
  const system = new Set(declarations.metrics.filter((m) => m.comesFrom === "system").map((m) => m.key));
  const fromSystem = result.metrics.filter((m) => system.has(m.key));
  // Those of them somebody provides: choosing a person opens the ways a person answers.
  const alsoTyped = fromSystem.filter((m) => !result.unasked.some((u) => u.id === m.id));
  // A number your system sends is not missing a person.
  const missing = result.source === "system" ? result.unasked.filter((u) => !fromSystem.some((m) => m.id === u.id)) : result.unasked;
  const waits = result.asked.some((a) => !a.from);
  const [board, ...boards] = result.dashboards;
  const [deck, ...decks] = result.decks;
  // Where invitations wait, the first number comes first, and the ways to what was made step back.
  const first = result.needsFirstValue && invites !== undefined;
  const panel = invites && (first || result.invite.length > 0) && <InvitePanel actions={invites} providersHref={afterHref(result.pack.installId, "providers")} onRecorded={() => setRecorded(true)} />;
  // From First Steps the number is asked here, once: with it in, the one way on is the closing screen; without it, the
  // person may leave it for later. Opening a dashboard would leave First Steps.
  const numberIn = !first || recorded;
  const main = first && !firstSteps ? ALSO : OPEN;
  const leaveNow = async () => {
    await later?.().catch(() => {});
    window.location.assign(firstSteps ? FIRST_STEPS_FINISH : "/");
  };
  const subtitle = asked === "pending" ? "Asking now…" : asked ? "" : result.asked.length ? "Nothing was sent just now." : "Nothing asks anyone yet.";
  return (
    <>
      <ScreenHeading title={`${result.pack.name} is set up`}>{subtitle}</ScreenHeading>
      <div className="space-y-5">
        {asked && asked !== "pending" && (isActionError(asked)
          ? <p role="alert" className={NOTE}>Nobody was asked: {asked.error} Ask from each Metric&rsquo;s page.</p>
          : <Lines title="Asked just now" items={askedNow(asked)} />)}
        {first && panel}
        {firstSteps ? <div className={PHONE_ACTIONS}>{numberIn
          ? <FullLoadLink href={FIRST_STEPS_DONE} className={OPEN}>Continue</FullLoadLink>
          : <Button type="button" variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" onClick={() => void leaveNow()}>Do this later</Button>}</div> : <div className={PHONE_ACTIONS}>
          {board && <FullLoadLink href={`/dashboards/${board.id}`} className={main}>Open the dashboard</FullLoadLink>}
          {deck && <FullLoadLink href={`/decks/${deck.id}/present`} className={board ? ALSO : main}>Open the slides</FullLoadLink>}
          {!board && !deck && <FullLoadLink href="/metrics" className={main}>Open your Metrics</FullLoadLink>}
        </div>}
        {!first && panel}
        {steps && <NextSteps actions={steps} />}
        <Lines title="Who is asked" items={askedLines(result)} />
        {waits && <p className={NOTE}>{firstSteps ? "Where nothing asks by itself, you can ask for the number from that metric\u2019s page." : <>Where nothing asks by itself, ask from the Metric&rsquo;s page, or give it a Workflow.</>}</p>}
        {alsoTyped.length > 0 && <p className={NOTE}>{namesWords(alsoTyped.map((m) => m.name))} can come from a system. Because you chose someone to provide {alsoTyped.length === 1 ? "it" : "them"}, {alsoTyped.length === 1 ? "it" : "they"} can be typed in too.</p>}
        {!result.mail && result.asked.length > 0 && <p className={NOTE}>{firstSteps ? "Email is not set up here, so requests are kept in a list in Ziffr (the Outbox) instead of being sent." : "Email is not set up here, so requests wait in the Outbox."}</p>}
        {missing.length > 0 && (
          <section aria-label="Nobody provides these yet" className="space-y-1.5">
            <h2 className="text-sm font-medium text-muted-foreground">Nobody provides these yet</h2>
            <ul className="stock divide-y divide-border rounded-[var(--radius-card)] px-4 text-sm">
              {missing.map((m) => (
                <li key={m.id} className="py-1 break-words"><FullLoadLink href={`/metrics/${m.slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-8">{m.name}</FullLoadLink></li>
              ))}
            </ul>
            {invites
              ? <FullLoadLink href={afterHref(result.pack.installId, "providers")} className={ALSO}>Choose who provides them</FullLoadLink>
              : <p className="text-sm text-muted-foreground">Open one to choose who provides it.</p>}
          </section>
        )}
        <Lines title="Good to know" items={[
          ...result.held.map((h) => (h.approves ? `You approve until ${h.for.name} has joined.` : `You are ${h.name} until ${h.for.name} has joined.`)),
          ...(invites && result.held.some((h) => h.approves) ? ["After they joined, use “Change who approves” on the Starter Kits page."] : []),
          ...(result.targets ? [`Targets are set for ${count(result.targets)}.`] : []),
          ...(addedPeople && result.dashboards.length ? ["Share the dashboard with new people once they have joined."] : []),
          ...(!invites && result.needsFirstValue && result.invite.length ? ["Your colleagues can be invited once you have sent one value yourself."] : []),
        ].filter((v, i, all) => all.indexOf(v) === i)} />
        <Lines title="Left out" items={result.leftOut.map((l) => `Not made: ${l.name}. ${l.why}`)} />
        {hasFlows && (
          <section aria-label="Connect n8n" className="space-y-1.5 text-sm">
            <h2 className="text-sm font-medium text-muted-foreground">Connect n8n</h2>
            <p>This Starter Kit brought a flow for n8n. Connect it, and Ziffr fills in its address, your Metric and a new key.</p>
            <FullLoadLink href="/kit-offers#flows-you-accepted" className={ALSO}>Connect n8n</FullLoadLink>
          </section>
        )}
        {result.source === "system" && fromSystem.length > 0 && (
          <section aria-label="Connect your system" className="text-sm">
            <h2 className="text-sm font-medium text-muted-foreground">Connect your system</h2>
            {/* People are only mentioned for the Metrics somebody was actually named to provide. */}
            {alsoTyped.length > 0 && <p>{namesWords(alsoTyped.map((m) => m.name))}: typed by hand until your system sends them. Once it is connected, remove the people from {alsoTyped.length === 1 ? "that Metric" : "those Metrics"}.</p>}
            {alsoTyped.length < fromSystem.length && <p>{namesWords(fromSystem.filter((m) => !alsoTyped.includes(m)).map((m) => m.name))}: no values until your system sends them.</p>}
            <FillFromN8n metrics={fromSystem} feeds={feeds} templates={result.templates} />
            <FillFromZapier metrics={fromSystem} feeds={feeds} />
            {result.templates.map((t) => t.id === "google-sheets" || t.id === "excel" ? (
              <p key={t.id}><FullLoadLink href={`/connect-${t.id === "excel" ? "excel" : "google-sheet"}?install=${result.pack.installId}`} className={ALSO}>Connect your {t.id === "excel" ? "Excel workbook" : "Google Sheet"}</FullLoadLink></p>
            ) : null)}
            {result.templates.length === 0 && !hasFlows && <p className="text-muted-foreground">This Starter Kit has no ready template for it.</p>}
          </section>
        )}
        {(boards.length > 0 || decks.length > 0) && (
          <p className="flex flex-wrap gap-x-4 text-sm">
            {boards.map((d) => <FullLoadLink key={d.id} href={`/dashboards/${d.id}`} className={PHONE_TEXT_LINK}>{d.name}</FullLoadLink>)}
            {decks.map((d) => <FullLoadLink key={d.id} href={`/decks/${d.id}/present`} className={PHONE_TEXT_LINK}>{d.name}</FullLoadLink>)}
          </p>
        )}
      </div>
    </>
  );
}
