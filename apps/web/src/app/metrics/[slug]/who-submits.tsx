// Who submits, the box on a Metric's Description tab (GLOSSARY: Submitter, Feed, Stand-in): who may send values for
// it, and for its owner and Editors the ways to add and remove people and Feeds. A server component: it gets only the
// Tokens the page may show (a form code only where metricExtras hands one out) and asks the core whom it may offer.
import Link from "next/link";
import { ExternalLink, KeyRound } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { Actor } from "@ziffr/core/actor";
import { SOURCE_LABEL } from "@ziffr/core/format";
import { submitterChoices } from "@ziffr/core/who-submits";
import { feedFiguresOfMetric, listFeeds } from "@ziffr/core/feeds";
import { feedTemplates, makeTemplates } from "@ziffr/core/feed-template-download";
import type { RouteView } from "@ziffr/core/prompt-route";
import type { Metric, Profile } from "@ziffr/core/types";
import { Person } from "@/components/avatar";
import { expectedSetting } from "@ziffr/core/expected-feeds";
import { ExpectedBy } from "./expected-by";
import { FeedControls, FeedFigure, RemoveFeed } from "./feed-picker";
import { FeedRunPanel } from "@/app/settings/feeds/feed-run-panel";
import { NextPrompt } from "./next-prompt";
import type { StoppedSubmitter } from "@ziffr/core/prompt-preview";
import { StandInSelect } from "./stand-in-select";
import { StoppedActions } from "./stopped-actions";
import { AddSubmitter, RemoveSubmitter } from "./submitter-controls";
import { removingWords } from "./submitter-words";
import { WAITING_STATE } from "./waiting-words";
import type { WaitingPerson } from "@ziffr/core/waiting-submitters";
import { isPracticeOrShowcase } from "@ziffr/core/practice";
import { can } from "@ziffr/core/actor";
import { unreachableSources } from "@ziffr/core/what-works-here";

/** A Token as the Metric's page may show it. */
type Row = { id: number; code: string | null; submitter_id: string; stand_in_id?: string | null; stands_in_for?: string | null; feed: boolean };

/** What removing a Submitter would do, from the Metric's Tokens as they are now. */
function removingSays(t: Row, tokens: Row[], people: Record<string, Profile>, ownerId: string, editor: boolean): string {
  const own = tokens.filter((x) => !x.stands_in_for);
  const named = (id: string) => people[id]?.name ?? "someone";
  return removingWords({
    name: named(t.submitter_id),
    contact: Boolean(people[t.submitter_id]?.contact),
    owner: t.submitter_id === ownerId,
    editor,
    standIn: t.stand_in_id ? named(t.stand_in_id) : null,
    standsFor: own.filter((x) => x.stand_in_id === t.submitter_id).map((x) => named(x.submitter_id)),
    otherPeople: own.filter((x) => !x.feed && x.submitter_id !== t.submitter_id).length,
    feed: own.some((x) => x.feed),
  });
}

/** What the owner can do for a Submitter who stopped requests: send them their form link, where this person may have
 * it, and, for the owner, have them asked whether they want the emails again. */
function StoppedRow({ metricId, person, code }: { metricId: number; person?: StoppedSubmitter; code: string | null }) {
  if (!person || (!code && !person.askAgain)) return null;
  return <StoppedActions metricId={metricId} personId={person.id} name={person.name} code={code} askAgain={person.askAgain} />;
}

/** The box. Adding and removing people is not offered in the demo, whose people nobody may change. */
export async function WhoSubmits({ actor, metric, tokens, people, promptWays, stopped, canEdit, demo, workflow, feeds, peopleList, guestStandIn, asked, waiting = [] }: {
  /** Named and not asked yet; given only for the owner and Editors. */
  waiting?: WaitingPerson[];
  /** The template and Feed the address asks to open, after the Metric was made with one. */
  asked?: { template?: string; feed?: string };
  /** Everyone who may be named a Stand-in, and the Guests already chosen as one, by the Submitter they cover. */
  peopleList: { id: string; name: string }[]; guestStandIn: Record<string, string>;
  actor: Actor; metric: Metric; tokens: Row[]; people: Record<string, Profile>; promptWays: Record<string, RouteView>; canEdit: boolean; demo: boolean;
  /** Submitters who stopped requests, as the core tells this person of them. */
  stopped: StoppedSubmitter[];
  /** Whether a Workflow asks for the Metric's values. */
  workflow: boolean; feeds: { id: string; name: string }[];
}) {
  const changes = canEdit && !demo;
  const isOwner = metric.owner_id === actor.personId;
  // An Editor, not the owner: the core offers and takes only people who see the Metric already.
  const editor = metric.owner_id !== actor.personId;
  const choices = changes ? await submitterChoices(actor, metric.id) : [];
  // The figure each Feed brings in for this Metric: set and shown only to who may change the Submitters.
  const figures = changes && tokens.some((t) => t.feed) ? await feedFiguresOfMetric(actor, metric.id).catch(() => ({} as Record<string, string>)) : {};
  // Nothing leaves a Practice or Showcase Workspace and the demo lets nobody in or out: no Invitation or Feed is offered there.
  const closed = demo || (canEdit && await isPracticeOrShowcase(actor.workspaceId));
  const invite = closed ? "closed" : can(actor, "manage-members") ? "may" : "ask";
  const makeFeed = closed ? "closed" : actor.role === "owner" || actor.role === "admin" ? "may" : "ask";
  // Templates are for Owners and Admins only; what the address names is opened only if it is one of each.
  const templates = makeFeed === "may" && canEdit ? feedTemplates() : [];
  const named = templates.some((t) => t.id === asked?.template) && feeds.some((f) => f.id === asked?.feed) ? { template: asked!.template!, feedId: asked!.feed! } : undefined;
  // The address can be typed by hand, so whether the named Feed sends only this Metric is read, not assumed.
  const onlyThisMetric = named ? (await listFeeds(actor).catch(() => [])).find((f) => f.id === named.feedId)?.metrics.every((m) => m.id === metric.id) : false;
  const offer = templates.length ? {
    templates, makeTemplates: makeTemplates(),
    initial: named && { ...named, onlyThisMetric },
  } : undefined;
  const expected = !metric.formula && tokens.some((t) => t.feed) ? await expectedSetting(actor, metric.id).catch(() => null) : null;
  const webForm = metric.sources.includes("web_form");
  // Only the channels that are set up here are named.
  const notSetUp = changes ? await unreachableSources(actor) : null;
  const listed = tokens.filter((t) => !t.feed && !t.stands_in_for);
  const waits = (id: string) => waiting.find((w) => w.personId === id);
  return (
    <section id="who-submits" className="scroll-mt-20 min-w-0 text-sm">
      <h2 className="mb-1 flex items-center gap-2 text-base leading-snug font-semibold"><KeyRound aria-hidden className="size-4" /> Who submits</h2>
      <p className="mb-3 text-xs text-muted-foreground">Who may send values for this metric: people, and Feeds (programs such as a CRM or an n8n flow).</p>
      <h3 className="mb-2 text-sm font-medium">People</h3>
      <ul className="space-y-2">
        {listed.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="flex min-w-0 items-center gap-x-2">
              <Person p={people[t.submitter_id]} />
            </span>
            {isOwner && !demo && <StandInSelect metricId={metric.id} submitterId={t.submitter_id} value={t.stand_in_id ?? null} people={peopleList.filter((x) => x.id !== t.submitter_id)} guestNote={guestStandIn[t.submitter_id] ? `A Guest cannot fill in for ${people[t.submitter_id]?.name.split(" ")[0] ?? "them"}: choose another Stand-in.` : undefined} />}
            {canEdit && !isOwner && t.stand_in_id && (() => {
              // The Stand-in sits with the Submitter they cover; their own form link is theirs, so only who may change the Metric sees it.
              const sit = tokens.find((x) => x.stands_in_for === t.submitter_id);
              return (
                <p className="text-xs text-muted-foreground">
                  Stand-in: <span className="text-foreground">{people[t.stand_in_id]?.name ?? "someone"}</span>
                  {sit?.code && webForm && <> · <Link href={`/submit/${sit.code}`} className="underline max-md:inline-flex max-md:min-h-11 max-md:items-center">Open form link</Link></>}
                </p>
              );
            })()}
            <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {!t.code ? null : webForm ? (
                <Link href={`/submit/${t.code}`} className={buttonVariants({ size: "sm", variant: "outline", className: "max-md:min-h-11 pointer-coarse:min-h-11" })}><ExternalLink aria-hidden /> Open form link</Link>
              ) : <code className="fig text-xs text-muted-foreground [overflow-wrap:anywhere]">{t.code}</code>}
              {changes && !t.stands_in_for && <RemoveSubmitter metricId={metric.id} personId={t.submitter_id} name={people[t.submitter_id]?.name ?? "this person"} says={removingSays(t, tokens, people, metric.owner_id, editor)} />}
            </span>
            {/* Someone not asked yet has no next request: their row says where they stand instead. */}
            {waits(t.submitter_id)
              ? <span className="w-full text-xs text-muted-foreground">{WAITING_STATE[waits(t.submitter_id)!.state]}</span>
              : promptWays[t.submitter_id] && <NextPrompt view={promptWays[t.submitter_id]} />}
            {!t.stands_in_for && t.submitter_id !== actor.personId && <StoppedRow metricId={metric.id} person={stopped.find((p) => p.id === t.submitter_id)} code={webForm ? t.code : null} />}
          </li>
        ))}
        {waiting.filter((w) => !listed.some((t) => t.submitter_id === w.personId)).map((w) => (
          <li key={w.personId} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 [overflow-wrap:anywhere]">{w.name}</span>
            <span className="text-xs text-muted-foreground">{WAITING_STATE[w.state]}</span>
          </li>
        ))}
        {!waiting.length && !listed.length && <li className="text-muted-foreground">Nobody yet.</li>}
      </ul>
      {changes && <AddSubmitter metric={{ id: metric.id, webForm, ways: metric.sources.filter((s) => !notSetUp?.has(s)).map((s) => SOURCE_LABEL[s]), workflow, archived: Boolean(metric.archived_at), fed: Boolean(metric.connect_way) || tokens.some((t) => t.feed) }} choices={choices} invite={invite} />}
      {changes && editor && <p className="mt-2 text-xs text-muted-foreground">You can add people who see this Metric already. Its owner can add anyone.</p>}
      {(canEdit || tokens.some((t) => t.feed)) && (
        <div className="mt-5 border-t border-border pt-4">
          <h3 className="mb-1 text-sm font-medium">Feeds</h3>
          <p className="mb-2 text-xs text-muted-foreground">A Feed sends values from another system, without anyone typing. An Owner or Admin makes Feeds on Connections.</p>
          <ul className="space-y-2">
            {tokens.filter((t) => t.feed).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                <Person p={people[t.submitter_id]} />
                {canEdit && <RemoveFeed metricId={metric.id} feedId={t.submitter_id} name={people[t.submitter_id]?.name ?? "this Feed"} />}
                {changes && <FeedFigure metricId={metric.id} feedId={t.submitter_id} name={people[t.submitter_id]?.name ?? "this Feed"} figure={figures[t.submitter_id] ?? null} canNarrow={actor.role === "owner" || actor.role === "admin"} />}
                {makeFeed === "may" && <div className="w-full"><FeedRunPanel feedId={t.submitter_id} /></div>}
              </li>
            ))}
            {!tokens.some((t) => t.feed) && <li className="text-muted-foreground">No Feed yet.</li>}
          </ul>
          {expected && <ExpectedBy metricId={metric.id} days={expected.days} tell={expected.tell} canChange={canEdit && !demo} canTell={!demo} />}
      {canEdit && <FeedControls metric={{ id: metric.id, name: metric.name, period: metric.period }} choices={feeds} taken={tokens.map((t) => t.submitter_id)} make={makeFeed} offer={offer} />}
        </div>
      )}
    </section>
  );
}
