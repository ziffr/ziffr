import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { Presentation } from "lucide-react";
import { can } from "@ziffr/core/actor";
import { visibleDashboards, visibleDecks } from "@/lib/access";
import { MADE_DECKS_ON } from "@ziffr/core/made-decks-on";
import { makeDeckFromDashboardForm } from "@/app/made-deck-actions";
import { currentActor, viewerId } from "@/lib/viewer";
import { deckDocuments } from "@ziffr/core/page-data";
import { deckCovers } from "@ziffr/core/deck-read";
import { drawDeckCover } from "@/decks/slides/made-drawing";
import { CoverBoundary } from "./cover-boundary";
import { SlideView } from "@/decks/slides/slide-view";
import { slideFontsHrefs } from "@/decks/slides/fonts";
import { getNumberStyle, getProfileMap, getToday } from "@/lib/data";
import { AnsweredForm } from "@/components/answered-form";
import { deckTemplateChoices } from "@ziffr/core/deck-templates";
import { NewDeckFromTemplate } from "@/components/new-deck-dialog";
import { FromAPack } from "@/components/from-a-pack";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { NewDashboardButton } from "@/components/new-dashboard-dialog";
import { dashboardLayouts } from "@ziffr/core/dashboard-layouts";
import { dashboardTemplateChoices } from "@ziffr/core/dashboard-templates";
import { featureAccess } from "@ziffr/core/feature-access";
import { cn } from "@/lib/utils";
import { DashboardDeck, PowerpointDrop, StarterKitLine } from "./start-cards";
import { isDemo } from "@/lib/auth";
import { mayHaveOwnPowerpoints } from "@ziffr/ee-own-powerpoint";
import { ownPowerpointOn } from "@/lib/own-powerpoint-switch";
import { NativeSelect } from "@/components/ui/native-select";
import { Field, FieldLabel } from "@/components/ui/field";
export default async function DecksPage() {
  const viewer = await viewerId();
  // Archived Decks and Dashboards are left out of the list and the picker; they still open by address.
  const access = (await visibleDecks(viewer)).filter((d) => !d.archived_at);
  const actor = await currentActor();
  const rows = await deckDocuments(actor);
  // One small picture per deck from the first slide, drawn on the server: a deck without one keeps its quiet box.
  const covers = MADE_DECKS_ON ? await deckCovers(actor) : {};
  const today = await getToday();
  // The team's Deck Templates and the Metrics this person may fill them with; nothing for a Guest. Only the names of
  // their creators go to the browser, never the rest of a profile.
  const choices = await deckTemplateChoices(actor);
  // Spec 0069: a deck made from a dashboard; only the dashboards this person opens are offered.
  // Not in the demo, whose visits make no such deck yet.
  const demo = await isDemo();
  const dashboards = MADE_DECKS_ON && can(actor, "create") && !demo ? (await visibleDashboards(viewer)).filter((d) => !d.archived_at) : [];
  // Offered only where it works: the screens are on and the plan includes it.
  const own = ownPowerpointOn() && mayHaveOwnPowerpoints(actor) && !demo && (await featureAccess(actor, "own_powerpoint")).value !== false;
  const [people, decks] = [await getProfileMap(), access.map((d) => ({ ...d, ...rows.find((r) => r.id === d.id) }))];
  // The start screen of someone who may make a deck and has none. The demo makes none, so it keeps the quiet card.
  const start = !decks.length && MADE_DECKS_ON && can(actor, "create") && !demo;
  // The own ones first: the card names one dashboard.
  const offered = [...dashboards].sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner")).map((d) => ({ id: d.id, name: d.name }));
  const numbers = start && offered.length ? (await dashboardLayouts(actor, [offered[0].id], dashboards)).get(offered[0].id)?.widgetCount ?? 0 : 0;
  const create = start && !offered.length ? await Promise.all([dashboardTemplateChoices(actor), getNumberStyle()]) : null;
  return (
    <>
      <PageHeader title="Decks" sub="Slides with your numbers, ready to present or download as PowerPoint">
        {can(actor, "create") && <Link href="/settings/appearance#app-content" className="text-sm underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">App Content</Link>}
        {own && !start && <Link href="/decks/own-powerpoint" className={cn(buttonVariants({ variant: "outline" }), "max-md:min-h-11")}>Fill your own PowerPoint</Link>}
        {/* With no Deck Template there is no window to offer a Pack in; an empty page offers it below. */}
        {choices.templates.length > 0 ? <NewDeckFromTemplate templates={choices.templates} metrics={choices.metrics} people={Object.fromEntries(choices.templates.map((t) => [t.owner_id, { name: people[t.owner_id]?.name ?? "" }]))} /> : decks.length > 0 && <FromAPack />}
      </PageHeader>
      {!start && <div className="mb-6 grid gap-4 sm:grid-cols-2">
        {dashboards.length > 0 && (
          <AnsweredForm action={makeDeckFromDashboardForm}>
            <Field>
              <FieldLabel htmlFor="deck-from-dashboard">Dashboard to make a deck from</FieldLabel>
              <div className="flex gap-2 max-sm:flex-col">
                <NativeSelect id="deck-from-dashboard" name="dashboard" className="min-w-0 flex-1 max-sm:w-full max-md:[&_select]:h-11">
                  {dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </NativeSelect>
                <Button type="submit" variant="outline" className="max-md:min-h-11">Make a deck from a dashboard</Button>
              </div>
            </Field>
          </AnsweredForm>
        )}
      </div>}
      {start ? (
        <>
          <div className={cn("grid gap-4", own && "md:grid-cols-2")}>
            <section className="stock flex flex-col gap-3 rounded-[14px] p-6 max-sm:p-4">
              <h2 className="text-lg font-bold">{offered.length ? "From your dashboard" : "Start with a dashboard"}</h2>
              {offered.length ? <DashboardDeck dashboards={offered} numbers={numbers} /> : (
                <>
                  <p className="text-muted-foreground">Put your numbers on one page. Ziffr turns it into slides with one click.</p>
                  {create && (
                    <div className={cn("mt-auto flex [&>button]:min-h-12", own ? "[&>button]:w-full" : "[&>button]:px-5")}>
                      <NewDashboardButton templates={create[0].templates} metrics={create[0].metrics} tags={create[0].tags} numberStyle={create[1]} label="Create a dashboard" />
                    </div>
                  )}
                </>
              )}
            </section>
            {own && (
              <section className="stock rounded-[14px] p-6 max-sm:p-4">
                <h2 className="text-lg font-bold">Or use your own PowerPoint</h2>
                <p className="mt-2 mb-3 text-muted-foreground">Upload a presentation you already use and say which number is which.</p>
                <PowerpointDrop />
              </section>
            )}
          </div>
          <StarterKitLine />
        </>
      ) : !decks.length ? (
        <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-10 text-center">
          <Presentation aria-hidden className="mx-auto mb-3 size-7 text-muted-foreground" />
          <p className="font-medium">{can(actor, "create") ? "No decks yet" : "Nothing has been shared with you yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{can(actor, "create") ? "Make one from a dashboard or a Deck Template. A Starter Kit brings templates." : "Ask whoever invited you."}</p>
          <FromAPack start className="mt-4" />
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {decks.map((d) => (
              <li key={d.id}>
                <Link href={d.role === "viewer" ? `/decks/${d.id}/present` : `/decks/${d.id}`} className="stock block rounded-[var(--radius-card)] p-4 no-underline transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-md">
                  <DeckPicture drawing={covers[d.id] ? drawDeckCover(covers[d.id], today) : null} />
                  <div className="font-medium">{d.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {d.made ? "Slides made by Ziffr" : "Made with the old editor"}, edited {formatDistanceToNow(new Date(d.updated_at), { addSuffix: true })}
                    {d.role !== "owner" && <span className="block">From {people[d.owner_id]?.name.split(" ")[0]}, you {d.role === "editor" ? "can edit it" : "can present it"}</span>}
                  </div>
                </Link>
              </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The first slide of a deck as a small picture, or the quiet box when there is none. Not a control, not read out: the
 * card's name says what it is. The slide scales to the box, which keeps its 16:9 shape, so nothing moves when it loads. */
function DeckPicture({ drawing }: { drawing: ReturnType<typeof drawDeckCover> }) {
  const slide = drawing?.slides[0];
  if (!drawing || !slide) return <div className="desk mb-3 aspect-video rounded-[var(--radius-control)]" aria-hidden />;
  return (
    <div className="pointer-events-none mb-3 aspect-video select-none overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)]" aria-hidden inert>
      {slideFontsHrefs(drawing.look.fonts).map((href) => <link key={href} rel="stylesheet" href={href} />)}
      <CoverBoundary><SlideView slide={slide} look={drawing.look} /></CoverBoundary>
    </div>
  );
}
