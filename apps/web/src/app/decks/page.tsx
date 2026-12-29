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
import { getProfileMap, getToday } from "@/lib/data";
import { AnsweredForm } from "@/components/answered-form";
import { deckTemplateChoices } from "@ziffr/core/deck-templates";
import { NewDeckFromTemplate } from "@/components/new-deck-dialog";
import { FromAPack } from "@/components/from-a-pack";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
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
  const dashboards = MADE_DECKS_ON && can(actor, "create") && !(await isDemo()) ? (await visibleDashboards(viewer)).filter((d) => !d.archived_at) : [];
  const own = ownPowerpointOn() && mayHaveOwnPowerpoints(actor) && !(await isDemo());
  const [people, decks] = [await getProfileMap(), access.map((d) => ({ ...d, ...rows.find((r) => r.id === d.id) }))];
  return (
    <>
      <PageHeader title="Decks" sub="16:9 slides with your numbers: present them, share them and download a PowerPoint.">
        {can(actor, "create") && <Link href="/settings/appearance#app-content" className="text-sm underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">App Content</Link>}
        {own && <Link href="/decks/own-powerpoint" className="text-sm underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">Fill your own PowerPoint</Link>}
        {/* With no Deck Template there is no window to offer a Pack in; an empty page offers it below. */}
        {choices.templates.length > 0 ? <NewDeckFromTemplate templates={choices.templates} metrics={choices.metrics} people={Object.fromEntries(choices.templates.map((t) => [t.owner_id, { name: people[t.owner_id]?.name ?? "" }]))} /> : decks.length > 0 && <FromAPack />}
      </PageHeader>
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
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
      </div>
      {!decks?.length ? (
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
