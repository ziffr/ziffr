"use client";
// The deck page of a deck Ziffr makes (GLOSSARY: Deck, Slide, Theme; spec 0069): its slides as drawn, and a form to show
// or hide each, write an own headline, type the answers and choose the design, emphasis, Theme and footer. What a Viewer sees is
// only the presentation, so this page is for the owner and Editors. The owner also shares, links and deletes the deck
// here; both may print or download it. It sends changes, never a document.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type MouseEvent } from "react";
import { toast } from "sonner";
import { clearMadeAnswers, footerOfMadeDeck, renameMadeDeck, saveMadeSlides, themeOfMadeDeck } from "@/app/made-deck-actions";
import { setDeckFontSet } from "@/app/theme-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { FontsPicker } from "@/components/fonts-picker";
import { SaveMadeDeckDialog } from "@/components/save-template-dialog";
import { ShareSheet } from "@/components/share-sheet";
import { ThemePicker } from "@/components/theme-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useShowViewLinks } from "@/components/view-links";
import { shown, unwrap } from "@/lib/action-error";
import { DownloadDeck } from "@/decks/file/download-deck";
import { slideFontsHrefs } from "@/decks/slides/fonts";
import { SlideView } from "@/decks/slides/slide-view";
import { TYPE_WORDS } from "@/decks/slides/type-words";
import type { DeckDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { themeFor } from "@ziffr/core/themes";
import type { Theme } from "@ziffr/core/types";
import type { DeckDescription } from "@ziffr/pack/deck-description";
import type { ComponentProps } from "react";
import { MAX_OFFERED_PER_DECK } from "@ziffr/core/offered-limits";
import { DeleteDeckDialog } from "../delete-deck";
import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";

type Props = { id: number; name: string; footer: string | null; themeId: number | null; themes: Theme[]; canAddThemes?: boolean; fontSet?: string | null; teamFontSet?: string; description: DeckDescription; drawing: DeckDrawing | null; leftOut: number; offeredGone?: number; tooMany?: number; sharing?: Sharing | null; asTemplate?: AsTemplate | null };
/** What saving the deck as a Deck Template needs; sent to its owner only. */
type AsTemplate = Pick<ComponentProps<typeof SaveMadeDeckDialog>, "metrics" | "existing">;

/** What the owner's Share panel needs; nobody else is sent it. */
type Sharing = Pick<ComponentProps<typeof ShareSheet>, "ownerId" | "people" | "shares" | "groups" | "reveals" | "canInvite">;

const ACTION = "inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] border border-input px-4 text-sm font-medium no-underline";

const SELECT = "mt-1 w-full";

/** The deck as an owner or Editor sees it. */
export function MadeDeckPage({ id, name, footer, themeId, themes, canAddThemes, fontSet = null, teamFontSet, description, drawing, leftOut, offeredGone = 0, tooMany = 0, sharing = null, asTemplate = null }: Props) {
  const [savingTemplate, setSavingTemplate] = useState(false);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const showLinks = useShowViewLinks();
  // The slides a View Link leaves out, which its panel says (spec 0061).
  const parts = description.slides.filter((s) => s.type === "snapshot").length;
  const { confirm, dialog } = useConfirm();
  const [design, setDesign] = useState(description.design);
  const [emphasis, setEmphasis] = useState(description.emphasis);
  const [deckName, setDeckName] = useState(name);
  const [deckFooter, setDeckFooter] = useState(footer ?? "");
  const [edits, setEdits] = useState<Record<string, { hidden: boolean; headline: string; answers: string[] }>>(() => Object.fromEntries(description.slides.map((s) => [s.id, { hidden: s.hidden, headline: s.headline ?? "", answers: s.answers.map((a) => a.text) }])));
  const set = (slideId: string, change: Partial<(typeof edits)[string]>) => setEdits((all) => ({ ...all, [slideId]: { ...all[slideId]!, ...change } }));

  const run = (work: () => Promise<unknown>, done: string, then?: () => void) =>
    start(async () => {
      try {
        unwrap(await work());
        then?.();
        toast.success(done);
        router.refresh();
      } catch (err) {
        toast.error("Not saved", { description: shown(err) });
      }
    });

  // What differs from the stored deck. Words are compared as they are stored: trimmed, with plain line ends.
  const slides = description.slides.flatMap((s) => {
    const e = edits[s.id]!;
    const same = e.hidden === s.hidden && e.headline.trim() === (s.headline ?? "") && e.answers.every((t, i) => t.replace(/\r\n?/g, "\n").trim() === s.answers[i]!.text);
    return same ? [] : [{ id: s.id, hidden: e.hidden, headline: e.headline.trim() || null, answers: s.answers.map((a, i) => ({ question: a.question, text: e.answers[i] ?? "" })) }];
  });
  const unsaved = slides.length > 0 || design !== description.design || emphasis !== description.emphasis || deckName.trim() !== name || deckFooter.trim() !== (footer ?? "");

  // Present and the print page show the stored deck, and leaving this page drops the form, so it asks first. A click
  // that opens another tab leaves the form as it is.
  const leave = (to: "present" | "print") => async (e: MouseEvent) => {
    if (!unsaved || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const word = to === "present" ? "Present" : "Print";
    if (await confirm({ title: `${word} without saving?`, description: `What you changed here is not saved. It is lost if you ${word.toLowerCase()} now.`, confirmLabel: `${word} without saving` })) router.push(`/decks/${id}/${to}`);
  };

  const save = () =>
    run(async () => {
      const first = await saveMadeSlides(id, { ...(design === description.design ? {} : { design }), ...(emphasis === description.emphasis ? {} : { emphasis }), slides });
      if (deckName.trim() !== name) unwrap(await renameMadeDeck(id, deckName));
      if (deckFooter.trim() !== (footer ?? "")) unwrap(await footerOfMadeDeck(id, deckFooter));
      return first;
    }, "Saved");

  // The preview draws the stored deck, so a design or emphasis is saved as soon as it is picked, as the Theme is. Where
  // saving is refused, the pick stays in the form and Save sends it again.
  const chooseDesign = (next: typeof design) => {
    setDesign(next);
    run(() => saveMadeSlides(id, { design: next, slides: [] }), "Design changed");
  };
  const chooseEmphasis = (next: typeof emphasis) => {
    setEmphasis(next);
    run(() => saveMadeSlides(id, { emphasis: next, slides: [] }), "Emphasis changed");
  };

  // The Theme and the fonts are saved as picked, and the slides drawn again.
  const redrawn = <T,>(saving: Promise<T>) => saving.then((r) => { router.refresh(); return r; });

  // The boxes empty with the stored answers, or the next save would write the old words back. Other changes stay.
  const clear = () => run(() => clearMadeAnswers(id), "Answers cleared", () => setEdits((all) => Object.fromEntries(Object.entries(all).map(([slideId, e]) => [slideId, { ...e, answers: e.answers.map(() => "") }]))));

  return (
    <div>
      {drawing && slideFontsHrefs(drawing.look.fonts).map((href) => <link key={href} rel="stylesheet" href={href} />)}
      <div className="mb-6 flex flex-wrap items-end gap-3 border-b border-border pb-5">
        <label className="min-w-0 flex-1 basis-60">
          <span className="text-sm text-muted-foreground">Name</span>
          <Input value={deckName} maxLength={120} onChange={(e) => setDeckName(e.target.value)} className="h-11 text-base md:h-9" />
        </label>
        {sharing && (
          <div className="[&_button]:min-h-11">
            <ShareSheet objectType="deck" objectId={id} name={name} {...sharing} />
          </div>
        )}
        {sharing && <Button type="button" variant="outline" className="min-h-11" onClick={() => (parts ? showLinks("deck", id, undefined, parts) : showLinks("deck", id))}>View links</Button>}
        {asTemplate && <Button type="button" variant="outline" className="min-h-11" onClick={() => (unsaved ? toast.error("Save your changes first", { description: "A Deck Template is made from the deck as saved." }) : setSavingTemplate(true))}>Save as Deck Template…</Button>}
        {asTemplate && savingTemplate && <SaveMadeDeckDialog deckId={id} description={description} {...asTemplate} onClose={() => setSavingTemplate(false)} />}
        <Link href={`/decks/${id}/print`} onClick={leave("print")} className={ACTION}>Print or PDF</Link>
        <DownloadDeck id={id} className="rounded-[var(--radius-control)] border border-input px-4" />
        <Link href={`/decks/${id}/present`} onClick={leave("present")} className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-primary px-4 text-sm font-medium text-primary-foreground no-underline">Present</Link>
      </div>

      {offeredGone > 0 && <p className="mb-4 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-3 text-sm">{offeredGone === 1 ? "1 slide shows" : `${offeredGone} slides show`} a Metric that is no longer available.</p>}
      {tooMany > 0 && <p role="status" className="mb-4 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-3 text-sm">{tooMany === 1 ? "1 slide is" : `${tooMany} slides are`} not shown: this deck holds more than {MAX_OFFERED_PER_DECK} offered Metrics. Take some out to see them again.</p>}
      {leftOut - offeredGone - tooMany > 0 && <p className="mb-4 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-3 text-sm">{leftOut - offeredGone - tooMany === 1 ? "1 slide is left out" : `${leftOut - offeredGone - tooMany} slides are left out`}: it shows a Metric or a Snapshot you cannot see.</p>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm">
          <span className="text-muted-foreground">Design</span>
          <NativeSelect value={design} disabled={pending} onChange={(e) => chooseDesign(e.target.value as typeof design)} className={SELECT}>
            <option value="band">Band</option>
            <option value="column">Column left</option>
            <option value="column-right">Column right</option>
            <option value="takeaway-bar">Takeaway bar</option>
            <option value="editorial">Editorial</option>
            <option value="open">Open</option>
            <option value="big-number">Big number</option>
            <option value="compact">Compact</option>
            <option value="kicker">Accent bar</option>
          </NativeSelect>
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Emphasis</span>
          <NativeSelect value={emphasis} disabled={pending} onChange={(e) => chooseEmphasis(e.target.value as typeof emphasis)} className={SELECT}>
            <option value="strong">Strong</option>
            <option value="quiet">Quiet</option>
          </NativeSelect>
        </label>
        <div className="min-w-0 text-sm">
          <span className="text-muted-foreground">App Content</span>
          <div className="mt-1 grid gap-2">
            <ThemePicker themes={themes} canAdd={canAddThemes} value={themeId} onChange={(v) => redrawn(themeOfMadeDeck(id, v))} />
            <FontsPicker value={fontSet} tokens={themeFor(themes, themeId)?.tokens} teamDefault={teamFontSet} help="A PowerPoint or Keynote file uses Arial and Georgia: there the fonts change only serif or sans." onChange={(key) => redrawn(setDeckFontSet(id, key))} />
          </div>
        </div>
        <label className="text-sm">
          <span className="text-muted-foreground">Footer</span>
          <Input value={deckFooter} maxLength={120} placeholder="The Theme's footer" onChange={(e) => setDeckFooter(e.target.value)} className="mt-1 h-11 text-base md:h-9" />
        </label>
      </div>

      <ol className="grid gap-6">
        {description.slides.map((s, i) => {
          const e = edits[s.id]!;
          const drawn = drawing?.slides.find((d) => d.id === s.id && !d.part);
          return (
            <li key={s.id} className="grid gap-3 rounded-[var(--radius-card)] border border-[var(--border)] p-3 sm:p-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className={e.hidden ? "opacity-50" : undefined}>
                {drawing && drawn ? <SlideView slide={drawn} look={drawing.look} /> : <div className="grid aspect-video place-items-center rounded-[var(--radius-control)] bg-muted text-sm text-muted-foreground">{e.hidden ? "Hidden: not in the presentation" : "Saved to show"}</div>}
              </div>
              <div className="grid content-start gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base">{i + 1}. {TYPE_WORDS[s.type] ?? s.type}</h2>
                  {s.type !== "about" && s.type !== "cover" && (
                    <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                      <Checkbox checked={!e.hidden} onCheckedChange={(on) => set(s.id, { hidden: !on })} />
                      Show
                    </label>
                  )}
                </div>
                {s.type !== "about" && s.type !== "cover" && (
                  <label className="text-sm">
                    <span className="text-muted-foreground">Own headline</span>
                    <Input value={e.headline} maxLength={140} placeholder="Ziffr writes one" onChange={(ev) => set(s.id, { headline: ev.target.value })} className="mt-1 h-11 text-base md:h-9" />
                  </label>
                )}
                {s.answers.map((a, k) => (
                  <label key={k} className="text-sm">
                    <span className="text-muted-foreground">{a.question}</span>
                    <Textarea value={e.answers[k] ?? ""} maxLength={400} onChange={(ev) => set(s.id, { answers: e.answers.map((t, j) => (j === k ? ev.target.value : t)) })} className="mt-1" />
                  </label>
                ))}
              </div>
            </li>
          );
        })}
      </ol>

      {/* In the flow, not stuck to the screen: a stuck bar lay over the slide titles and the Footer field (QA B2). */}
      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border py-3 max-md:pb-20">
        <Button onClick={save} disabled={pending} className="min-h-11">{pending ? "Saving…" : "Save changes"}</Button>
        {description.slides.some((s) => s.answers.length > 0) && <Button variant="outline" disabled={pending} onClick={clear} className="min-h-11">Clear answers</Button>}
        {sharing && <Button variant="ghost" onClick={() => setDeleting(true)} className="ml-auto min-h-11 text-destructive">Delete…</Button>}
      </div>
      {dialog}
      {deleting && <DeleteDeckDialog deckId={id} name={name} made onClose={() => setDeleting(false)} />}
    </div>
  );
}
