"use client";
// The deck page of a deck Ziffr makes (GLOSSARY: Deck, Slide, Theme; spec 0069): one slide at a time in the slide editor,
// to show or hide, give an own headline and answer, and one Look panel for the design, emphasis, App Content, fonts and footer. What a
// Viewer sees is only the presentation, so this page is for the owner and Editors. The header has one main action,
// Present, then Share and View links (the owner's), Export and a ⋯ menu. Words typed here are saved as they are typed
// (after a short pause), by the same server actions as before; the owner also deletes the deck from ⋯. It sends changes,
// never a document.
import { Check, Download, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type MouseEvent } from "react";
import { toast } from "sonner";
import { clearMadeAnswers, footerOfMadeDeck, renameMadeDeck, saveMadeSlides, themeOfMadeDeck } from "@/app/made-deck-actions";
import { setDeckFontSet } from "@/app/theme-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { FontsPicker } from "@/components/fonts-picker";
import { TrailName } from "@/components/page-trail";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { SaveMadeDeckDialog } from "@/components/save-template-dialog";
import { ShareSheet } from "@/components/share-sheet";
import { ThemePicker } from "@/components/theme-picker";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useShowViewLinks } from "@/components/view-links";
import { shown, unwrap } from "@/lib/action-error";
import { DOWNLOAD_KINDS, useDeckDownload } from "@/decks/file/download-deck";
import { slideFontsHrefs } from "@/decks/slides/fonts";
import { DESIGN_WORDS, LookPanel } from "@/decks/slides/look-panel";
import { chartChoices, notesChoice, staysTable, type ChartEdit, type SlideEdit } from "@/decks/slides/slide-card";
import type { PartForm } from "@ziffr/core/deck-drawing/slides/parts-chart";
import { SlideEditor } from "@/decks/slides/slide-editor";
import type { DeckDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { themeFor } from "@ziffr/core/themes";
import type { Theme } from "@ziffr/core/types";
import type { DeckDescription } from "@ziffr/pack/deck-description";
import type { ComponentProps } from "react";
import { MAX_OFFERED_PER_DECK } from "@ziffr/core/offered-limits";
import { DeleteDeckDialog } from "../delete-deck";

type Props = { id: number; name: string; footer: string | null; themeId: number | null; themes: Theme[]; canAddThemes?: boolean; fontSet?: string | null; teamFontSet?: string; description: DeckDescription; drawing: DeckDrawing | null; leftOut: number; offeredGone?: number; tooMany?: number; sharing?: Sharing | null; asTemplate?: AsTemplate | null; startSlide?: string; partForms?: Record<string, PartForm[]>; promote?: string | null; revision?: string };
/** What saving the deck as a Deck Template needs; sent to its owner only. */
type AsTemplate = Pick<ComponentProps<typeof SaveMadeDeckDialog>, "metrics" | "existing">;

/** What the owner's Share panel needs; nobody else is sent it. */
type Sharing = Pick<ComponentProps<typeof ShareSheet>, "ownerId" | "people" | "shares" | "groups" | "reveals" | "canInvite">;

/** A button-sized tap target for a menu opener: 44 px high and wide. */
const OPENER = "inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3.5 text-sm font-medium shadow-xs hover:bg-muted aria-expanded:bg-muted disabled:opacity-50";

/** How long the page waits after the last keystroke before it saves what was typed. */
const SAVE_AFTER_MS = 900;

/** The deck as an owner or Editor sees it. */
export function MadeDeckPage({ id, name, footer, themeId, themes, canAddThemes, fontSet = null, teamFontSet, description, drawing, leftOut, offeredGone = 0, tooMany = 0, sharing = null, asTemplate = null, startSlide, partForms, promote = null, revision }: Props) {
  const [savingTemplate, setSavingTemplate] = useState(false);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const showLinks = useShowViewLinks();
  const { busy: downloading, download } = useDeckDownload(id);
  // The slides a View Link leaves out, which its panel says (spec 0061).
  const parts = description.slides.filter((s) => s.type === "snapshot").length;
  const { confirm, dialog } = useConfirm();
  const [design, setDesign] = useState(description.design);
  const [emphasis, setEmphasis] = useState(description.emphasis);
  const [deckName, setDeckName] = useState(name);
  const [deckFooter, setDeckFooter] = useState(footer ?? "");
  const [edits, setEdits] = useState<Record<string, SlideEdit>>(() => Object.fromEntries(description.slides.map((s) => [s.id, { hidden: s.hidden, headline: s.headline ?? "", answers: s.answers.map((a) => a.text), chart: chartChoices(s), notes: notesChoice(s) }])));
  const set = (slideId: string, change: Partial<SlideEdit>) => setEdits((all) => ({ ...all, [slideId]: { ...all[slideId]!, ...change } }));
  // Whether the last save was refused, and which state of the form it was: the page does not send the same refused state
  // again by itself, a Try again or another change does.
  const [failed, setFailed] = useState(false);
  const [tried, setTried] = useState("");

  const run = (work: () => Promise<unknown>, done: string | null, then?: () => void) =>
    start(async () => {
      try {
        unwrap(await work());
        then?.();
        setFailed(false);
        if (done) toast.success(done);
        router.refresh();
      } catch (err) {
        setFailed(true);
        toast.error("Not saved", { description: shown(err) });
      }
    });

  // When the stored deck changes under the form (someone else saved, or this page's own save came back), a field the
  // person has not touched takes the new stored value, so a later autosave never writes an old value over a newer one.
  // A field they did touch stays as typed. The form compares only against what is stored, so it sends only real changes.
  const before = useRef({ description, name, footer });
  useEffect(() => {
    const old = before.current;
    if (old.description === description && old.name === name && old.footer === footer) return;
    before.current = { description, name, footer };
    if (description.design !== old.description.design) setDesign((d) => (d === old.description.design ? description.design : d));
    if (description.emphasis !== old.description.emphasis) setEmphasis((v) => (v === old.description.emphasis ? description.emphasis : v));
    if (name !== old.name) setDeckName((v) => (v === old.name ? name : v));
    if (footer !== old.footer) setDeckFooter((v) => (v === (old.footer ?? "") ? (footer ?? "") : v));
    setEdits((cur) => Object.fromEntries(description.slides.map((s) => {
      const o = old.description.slides.find((x) => x.id === s.id);
      const e = cur[s.id];
      if (!e || !o) return [s.id, { hidden: s.hidden, headline: s.headline ?? "", answers: s.answers.map((a) => a.text), chart: chartChoices(s), notes: notesChoice(s) }];
      const [was, now] = [chartChoices(o), chartChoices(s)];
      return [s.id, {
        hidden: e.hidden === o.hidden ? s.hidden : e.hidden,
        headline: e.headline.trim() === (o.headline ?? "") ? (s.headline ?? "") : e.headline,
        chart: now && e.chart && was ? {
          form: e.chart.form === was.form ? now.form : e.chart.form,
          target: e.chart.target === was.target ? now.target : e.chart.target,
          periods: e.chart.periods === was.periods ? now.periods : e.chart.periods,
        } : now,
        notes: e.notes === notesChoice(o) ? notesChoice(s) : e.notes,
        answers: s.answers.map((a, i) => (e.answers[i] ?? "").replace(/\r\n?/g, "\n").trim() === (o.answers[i]?.text ?? "") ? a.text : (e.answers[i] ?? "")),
      }];
    })));
  }, [description, name, footer]);

  // What differs from the stored deck. Words are compared as they are stored: trimmed, with plain line ends.
  const slides = description.slides.flatMap((s) => {
    const e = edits[s.id]!;
    const same = e.hidden === s.hidden && e.headline.trim() === (s.headline ?? "") && e.answers.every((t, i) => t.replace(/\r\n?/g, "\n").trim() === s.answers[i]!.text);
    // Of the chart only what was changed is sent.
    const stored = chartChoices(s);
    const chart = Object.fromEntries(Object.entries(e.chart ?? {}).filter(([key, value]) => value !== stored?.[key as keyof ChartEdit] && !(key === "target" && e.chart?.form === "table")));
    // The notes switch is sent only for a slide that stays a table.
    const notes = staysTable(s.type, e.chart) && e.notes !== notesChoice(s) ? { notes: e.notes === true } : {};
    return same && !Object.keys(chart).length && !("notes" in notes) ? [] : [{ id: s.id, hidden: e.hidden, headline: e.headline.trim() || null, answers: s.answers.map((a, i) => ({ question: a.question, text: e.answers[i] ?? "" })), ...chart, ...notes }];
  });
  const unsaved = slides.length > 0 || design !== description.design || emphasis !== description.emphasis || deckName.trim() !== name || deckFooter.trim() !== (footer ?? "");

  // Present and the print page show the stored deck, and leaving this page drops the form, so it asks first (only in the
  // moment before a change is saved, or when saving was refused). A click that opens another tab leaves the form as it is.
  const goTo = async (to: "present" | "print") => {
    const word = to === "present" ? "Present" : "Print";
    if (!unsaved || await confirm({ title: `${word} without saving?`, description: `What you changed here is not saved. It is lost if you ${word.toLowerCase()} now.`, confirmLabel: `${word} without saving` })) router.push(`/decks/${id}/${to}`);
  };
  const leave = (e: MouseEvent) => {
    if (!unsaved || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    void goTo("present");
  };

  const save = () =>
    run(async () => {
      const first = await saveMadeSlides(id, { ...(design === description.design ? {} : { design }), ...(emphasis === description.emphasis ? {} : { emphasis }), slides }, revision);
      if (deckName.trim() !== name) unwrap(await renameMadeDeck(id, deckName));
      if (deckFooter.trim() !== (footer ?? "")) unwrap(await footerOfMadeDeck(id, deckFooter));
      return first;
    }, null);

  // Typed words are saved a moment after the last change, by the same call as the old Save button. A name left empty waits.
  const formKey = JSON.stringify([slides, deckName.trim(), deckFooter.trim(), design, emphasis]);
  useEffect(() => {
    if (!unsaved || pending || !deckName.trim() || formKey === tried) return;
    const timer = setTimeout(() => { setTried(formKey); save(); }, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }); // eslint-disable-line react-hooks/exhaustive-deps -- runs after every render: it reads the form as it is now

  // The preview draws the stored deck, so a design or emphasis is saved as soon as it is picked, as the Theme is. Where
  // saving is refused, the pick stays in the form and Try again sends it again.
  const chooseDesign = (next: typeof design) => {
    setDesign(next);
    run(() => saveMadeSlides(id, { design: next, slides: [] }, revision), null);
  };
  const chooseEmphasis = (next: typeof emphasis) => {
    setEmphasis(next);
    run(() => saveMadeSlides(id, { emphasis: next, slides: [] }, revision), null);
  };

  // The Theme and the fonts are saved as picked, and the slides drawn again.
  const redrawn = <T,>(saving: Promise<T>) => saving.then((r) => { router.refresh(); return r; });

  // The boxes empty with the stored answers, or the next save would write the old words back. Other changes stay.
  const clear = () => run(() => clearMadeAnswers(id), "Answers cleared", () => setEdits((all) => Object.fromEntries(Object.entries(all).map(([slideId, e]) => [slideId, { ...e, answers: e.answers.map(() => "") }]))));
  const hasAnswers = description.slides.some((s) => s.answers.length > 0);

  const status = pending ? "Saving…" : failed ? "Not saved" : unsaved ? "Unsaved changes" : "Saved";
  const theme = themeFor(themes, themeId);
  const summary = [DESIGN_WORDS[design], emphasis === "strong" ? "Strong" : "Quiet", theme?.name ?? "Team App Content"].join(" · ");

  return (
    <div>
      {drawing && slideFontsHrefs(drawing.look.fonts).map((href) => <link key={href} rel="stylesheet" href={href} />)}
      <PageHeader
        title={
          <>
            <TrailName name={name} />
            {/* The deck's name is the title and is edited where it stands. */}
            <Input aria-label="Deck name" value={deckName} maxLength={120} onChange={(e) => setDeckName(e.target.value)} className="-ml-2 h-11 w-full min-w-0 border-transparent bg-transparent px-2 text-[length:inherit] font-[inherit] leading-tight shadow-none hover:border-input" />
          </>
        }
        sub={
            <span role="status" className="flex min-h-5 items-center gap-1.5 text-sm font-normal text-muted-foreground">
            {status === "Saved" && <Check aria-hidden className="size-4" />}
            {status}
            {failed && <Button type="button" variant="link" size="text" className="min-h-11 px-1" onClick={() => { setTried(formKey); save(); }}>Try again</Button>}
          </span>
        }
        keepOnPhone
      >
        <Link href={`/decks/${id}/present`} onClick={leave} className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-primary px-4 text-sm font-medium text-primary-foreground no-underline">Present</Link>
        {sharing && (
          <ButtonGroup className="[&_button]:min-h-11 [&_button]:border-transparent [&_button]:bg-transparent [&_button]:shadow-none">
            <ShareSheet objectType="deck" objectId={id} name={name} {...sharing} />
            <Button type="button" variant="outline" onClick={() => (parts ? showLinks("deck", id, undefined, parts) : showLinks("deck", id))}>View links</Button>
          </ButtonGroup>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger disabled={downloading} className={OPENER}>
            <Download aria-hidden className="size-4" />
            {downloading ? "Preparing…" : "Export"}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Download</DropdownMenuLabel>
              {DOWNLOAD_KINDS.map(({ kind, words, hint }) => (
                <DropdownMenuItem key={kind} onClick={() => download(kind)} className="min-h-11 flex-col items-start justify-center gap-0 text-base md:text-sm">
                  {words}
                  {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void goTo("print")} className="min-h-11 text-base md:text-sm">Print or PDF</DropdownMenuItem>
            {asTemplate && <DropdownMenuItem onClick={() => (unsaved ? toast.error("Wait until it is saved", { description: "A Deck Template is made from the deck as saved." }) : setTimeout(() => setSavingTemplate(true), 0))} className="min-h-11 text-base md:text-sm">Save as Deck Template…</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
        {(hasAnswers || sharing || promote) && (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="More for this deck" className={`${OPENER} justify-center`}><MoreHorizontal aria-hidden className="size-4" /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 max-w-[calc(100vw-2rem)]">
              {promote && <DropdownMenuItem onClick={() => router.push(promote)} className="min-h-11 text-base md:text-sm">Promote…</DropdownMenuItem>}
              {hasAnswers && <DropdownMenuItem disabled={pending} onClick={clear} className="min-h-11 text-base md:text-sm">Clear answers</DropdownMenuItem>}
              {hasAnswers && sharing && <DropdownMenuSeparator />}
              {sharing && <DropdownMenuItem variant="destructive" onClick={() => setTimeout(() => setDeleting(true), 0)} className="min-h-11 text-base md:text-sm">Delete deck…</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </PageHeader>
      {asTemplate && savingTemplate && <SaveMadeDeckDialog deckId={id} description={description} {...asTemplate} onClose={() => setSavingTemplate(false)} />}

      {offeredGone > 0 && <p className="mb-4 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-3 text-sm">{offeredGone === 1 ? "1 slide shows" : `${offeredGone} slides show`} a Metric that is no longer available.</p>}
      {tooMany > 0 && <p role="status" className="mb-4 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-3 text-sm">{tooMany === 1 ? "1 slide is" : `${tooMany} slides are`} not shown: this deck holds more than {MAX_OFFERED_PER_DECK} offered Metrics. Take some out to see them again.</p>}
      {leftOut - offeredGone - tooMany > 0 && <p className="mb-4 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-3 text-sm">{leftOut - offeredGone - tooMany === 1 ? "1 slide is left out" : `${leftOut - offeredGone - tooMany} slides are left out`}: it shows a Metric or a Snapshot you cannot see.</p>}

      <LookPanel
        design={design}
        emphasis={emphasis}
        footer={deckFooter}
        pending={pending}
        summary={summary}
        onDesign={chooseDesign}
        onEmphasis={chooseEmphasis}
        onFooter={setDeckFooter}
        theme={<ThemePicker stacked linkLabel="Edit App Content" themes={themes} canAdd={canAddThemes} value={themeId} onChange={(v) => redrawn(themeOfMadeDeck(id, v))} />}
        fonts={<FontsPicker stacked value={fontSet} tokens={theme?.tokens} teamDefault={teamFontSet} onChange={(key) => redrawn(setDeckFontSet(id, key))} />}
      />

      <SlideEditor slides={description.slides} edits={edits} drawing={drawing} start={startSlide} partForms={partForms} onChange={set} />
      {dialog}
      {deleting && <DeleteDeckDialog deckId={id} name={name} made onClose={() => setDeleting(false)} />}
    </div>
  );
}
