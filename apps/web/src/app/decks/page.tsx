import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { Presentation } from "lucide-react";
import { can } from "@ziffr/core/actor";
import { visibleDashboards, visibleDecks } from "@/lib/access";
import { MADE_DECKS_ON } from "@ziffr/core/made-decks-on";
import { makeDeckFromDashboardForm } from "@/app/made-deck-actions";
import { getProfileMap } from "@/lib/data";
import { currentActor, viewerId } from "@/lib/viewer";
import { deckDocuments } from "@ziffr/core/page-data";
import { createDeck } from "@/app/deck-actions";
import { AnsweredForm } from "@/components/answered-form";
import { importSeedOf, deckTemplateChoices } from "@ziffr/core/deck-templates";
import { NewDeckFromTemplate } from "@/components/new-deck-dialog";
import { FromAPack } from "@/components/from-a-pack";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isDemo } from "@/lib/auth";
import { SlideEditorOnly } from "@/decks/slide-editor-only";
import { NativeSelect } from "@/components/ui/native-select";
import { Field, FieldLabel } from "@/components/ui/field";
export default async function DecksPage() {
  const viewer = await viewerId();
  const access = await visibleDecks(viewer);
  const actor = await currentActor();
  const rows = await deckDocuments(actor);
  // The team's Deck Templates and the Metrics this person may fill them with; nothing for a Guest. Only the names of
  // their creators go to the browser, never the rest of a profile.
  const choices = await deckTemplateChoices(actor);
  // Spec 0069: a deck made from a dashboard; only the dashboards this person opens are offered.
  // Not in the demo, whose visits make no such deck yet.
  const dashboards = MADE_DECKS_ON && can(actor, "create") && !(await isDemo()) ? await visibleDashboards(viewer) : [];
  const [people, decks] = [await getProfileMap(), access.map((d) => ({ ...d, ...rows.find((r) => r.id === d.id) }))];
  return (
    <>
      <PageHeader title="Decks" sub="16:9 slides with your numbers: present them, share them and download a PowerPoint.">
        {can(actor, "create") && <Link href="/themes" className="text-sm underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">Themes</Link>}
        {/* With no Deck Template there is no window to offer a Pack in; an empty page offers it below. */}
        {choices.templates.length > 0 ? <NewDeckFromTemplate templates={choices.templates} metrics={choices.metrics} people={Object.fromEntries(choices.templates.map((t) => [t.owner_id, { name: people[t.owner_id]?.name ?? "" }]))} /> : decks.length > 0 && <FromAPack />}
      </PageHeader>
      {/* The two ways to start a deck stand in one grid: a label above each field, equal widths and heights, one column on a phone. */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        {can(actor, "create") && (
          // An empty deck is drawn by hand in the slide editor, so it is offered only where that can show.
          <SlideEditorOnly>
            <AnsweredForm action={createDeck}>
              <Field>
                <FieldLabel htmlFor="new-deck-name">Name of the new deck</FieldLabel>
                <div className="flex gap-2 max-sm:flex-col">
                  <Input id="new-deck-name" name="name" placeholder="Name of the new deck" className="min-w-0 flex-1 max-md:h-11 max-md:text-base" />
                  <Button type="submit" className="max-md:min-h-11">New deck</Button>
                </div>
              </Field>
            </AnsweredForm>
          </SlideEditorOnly>
        )}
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
          <p className="mt-1 text-sm text-muted-foreground">{can(actor, "create") ? "Make one from a dashboard or a Deck Template. A Pack brings templates." : "Ask whoever invited you."}</p>
          <FromAPack start className="mt-4" />
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {decks.map((d) => {
            // A deck Ziffr makes keeps its slides in a list its page reads; only the editor's are counted here.
            const slides = d.document ? Object.values((d.document as { store?: Record<string, { typeName?: string; type?: string }> }).store ?? {}).filter((r) => r.typeName === "shape" && r.type === "frame").length : 0;
            return (
              <li key={d.id}>
                <Link href={d.role === "viewer" ? `/decks/${d.id}/present` : `/decks/${d.id}`} className="stock block rounded-[var(--radius-card)] p-4 no-underline transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-md">
                  <div className="desk mb-3 aspect-video rounded-[var(--radius-control)]" aria-hidden />
                  <div className="font-medium">{d.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {d.made ? "Slides made by Ziffr" : importSeedOf(d.document) ? "Slides from a Deck Template" : <><span className="fig">{slides}</span> slide{slides === 1 ? "" : "s"}</>}, edited {formatDistanceToNow(new Date(d.updated_at), { addSuffix: true })}
                    {d.role !== "owner" && <span className="block">From {people[d.owner_id]?.name.split(" ")[0]}, you {d.role === "editor" ? "can edit it" : "can present it"}</span>}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
