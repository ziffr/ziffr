"use client";
// App Content (GLOSSARY: Theme, App Content; spec 0121): the Content tab of Appearance. Pick one in the toolbar, change it
// in the controls and see a slide, real widgets and a mail wear it. The same editor frame as the App tab.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { ChevronDown, Copy, Ellipsis, FileDown, GitBranch, Plus, Sparkles, Star, Trash2, Undo2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ThemeScope } from "@/components/theme-scope";
import { WidgetFrame, type FrameWidget } from "@/components/widget-frame";
import { VersionsPanel } from "@/components/versions-panel";
import { addStandardTheme, deleteTheme, duplicateTheme, importTheme, saveTheme, setDefaultFontSet, setDefaultTheme, themeLogoSource } from "@/app/theme-actions";
import { FontsPicker } from "@/components/fonts-picker";
import { fontSet } from "@ziffr/core/font-sets";
import { downloadTheme } from "@/lib/theme-download";
import { isActionError } from "@/lib/action-error";
import { checkThemeFile, THEME_FILE_LIMITS } from "@ziffr/core/theme-file";
import { STANDARD_THEMES } from "@ziffr/core/standard-themes";
import type { Problem } from "@ziffr/core/json-check";
import { slideDesign, slideTones } from "@ziffr/core/themes";
import { darkOf, tokensForViewer } from "@ziffr/core/theme-dark";
import { SlidePreview, SlidesEditor } from "./slides-editor";
import { EmailPreview } from "./email-preview";
import type { CanvasData, FontId, Theme, ThemeSlides, ThemeTokens } from "@ziffr/core/types";
import { cn } from "@/lib/utils";
import { contentCauses, contentLabel, contentNotes, fixContent, keepContentInStep, withColour } from "@/lib/app-content-draft";
import { useConfirm } from "@/components/confirm-dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ColourRow, ControlGroup, EditorFrame, FontChooser, JumpBar, PreviewSwitch, SizeRow, revealIn, useLeaveGuard } from "@/components/look-editor-kit";

// The colours only Slide Elements use (spec 0057), each with the tone it stands for while a Theme names none.
const SLIDE_COLOURS = [
  { key: "cover", tone: "cover", label: "Cover" },
  { key: "coverText", tone: "cover-text", label: "Cover text" },
  { key: "coverAccent", tone: "cover-accent", label: "Cover accent" },
  { key: "soft", tone: "soft", label: "Soft accent" },
] as const;

/** App Content (GLOSSARY: Theme): the Workspace's own looks for what Ziffr draws for others, Ziffr's standard ones to add, and files to import and export. Whoever may change them edits in the page, beside real widgets, a slide and a mail that wear every change as it is made; everyone else sees the same, read-only. `standardKey` is set when a standard look is being looked at before it is added. */
export function ThemesScreen({ data, current, standardKey, workspaceName }: { data: CanvasData; current: Theme; standardKey: string | null; workspaceName: string }) {
  const router = useRouter();
  const [t, setT] = useState<ThemeTokens>(current.tokens);
  const [slides, setSlides] = useState<ThemeSlides>(current.slides);
  const [name, setName] = useState(current.name);
  const [versions, setVersions] = useState(false);
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const manages = data.canEditThemes;
  // A standard look is only looked at: it becomes editable once it is added to the Workspace.
  const can = manages && !standardKey;
  // Matching colours move together while this is on; a colour set by hand is "pinned" and never moves on its own.
  const [sync, setSync] = useState(true);
  const [pinned, setPinned] = useState<ReadonlySet<string>>(() => new Set());
  const [moved, setMoved] = useState<string[]>([]);
  const [fixNote, setFixNote] = useState<string | null>(null);
  // The colours as they were before the last change by hand, for "Undo this change".
  const [before, setBefore] = useState<ThemeTokens | null>(null);
  const [importing, setImporting] = useState(false);
  // The preview as designed, or in the dark variant (#583): what a viewer in a dark Appearance sees.
  const [previewDark, setPreviewDark] = useState<"designed" | "dark">("designed");
  // The last thing changed: the parts of the preview that are drawn with it are outlined.
  const [mark, setMark] = useState<string | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const darkVariant = darkOf(t);
  const dark = previewDark === "dark" && darkVariant !== null;
  const teamFonts = fontSet(data.teamFontSet);
  const dirty = can && (name !== current.name || JSON.stringify(t) !== JSON.stringify(current.tokens) || JSON.stringify(slides) !== JSON.stringify(current.slides));
  const set = <K extends keyof ThemeTokens>(k: K, v: ThemeTokens[K]) => { setMark(k); setT((x) => ({ ...x, [k]: v })); };
  const draft: Theme = { ...current, name, tokens: t, slides };
  // The advice only advises: a Theme has always saved as written, and the core cleans what arrives.
  const causes = useMemo(() => contentCauses(contentNotes(t), pinned), [t, pinned]);
  useLeaveGuard(dirty, confirm);

  const resetMarks = () => { setPinned(new Set()); setMoved([]); setFixNote(null); setBefore(null); setMark(null); };
  /** A colour typed or picked by hand: pinned; with the switch on, the colours that would otherwise fail follow it. */
  const setColour = (key: string, v: string) => {
    const nextPinned = new Set(pinned).add(key);
    const next = withColour(t, key, v);
    setBefore(t); setPinned(nextPinned); setFixNote(null); setMark(key.split(".")[0]);
    if (sync) { const r = keepContentInStep(next, nextPinned); setT(r.tokens); setMoved(r.moved.filter((l) => l !== contentLabel(key))); } else { setT(next); setMoved([]); }
  };
  const followAgain = (key: string) => {
    const nextPinned = new Set(pinned); nextPinned.delete(key);
    setPinned(nextPinned);
    if (sync) { const r = keepContentInStep(t, nextPinned); setT(r.tokens); setMoved(r.moved); }
  };
  const fix = () => {
    const fixed = fixContent(t, pinned);
    if (!fixed) { setFixNote("No shade works. Undo the change."); return; }
    setBefore(t); setT(fixed); setFixNote(null); setMoved([]);
  };
  const undo = () => { if (before) { setT(before); setBefore(null); setMoved([]); setFixNote(null); } };
  const discard = () => { setT(current.tokens); setSlides(current.slides); setName(current.name); resetMarks(); };
  // Ziffr's own standard look, as a draft: nothing is stored until Save.
  const reset = async () => {
    if (!(await confirm({ title: "Reset to Ziffr's?", description: "The colours, fonts and corners become Ziffr's. Logo and slide settings stay. Save to keep it.", confirmLabel: "Reset" }))) return;
    resetMarks(); setBefore(t); setT(STANDARD_THEMES[0].tokens);
  };
  // A save or a restored Version brings a newer Theme: the draft starts again from it.
  const [seen, setSeen] = useState(current.updated_at);
  if (seen !== current.updated_at) { setSeen(current.updated_at); setVersions(false); discard(); }

  // Real widgets with real numbers, so App Content is judged on what it will actually show.
  // Metrics with values come first: a sample with none shows "No values to show yet" and a story its raw {placeholders}.
  const withValues = data.metrics.filter((m) => (data.series[m.slug] ?? []).length > 0);
  const ids = [...withValues, ...data.metrics.filter((m) => !withValues.includes(m))].slice(0, 3).map((m) => m.id);
  const samples: { uses: string; wide?: boolean; widget: FrameWidget }[] = ids.length
    ? [
        { uses: "good bad surface", widget: { template: "number", metric_ids: [ids[0]], settings: { window: 12 }, title: null } },
        { uses: "band accent surface", widget: { template: "gauge", metric_ids: [ids[2] ?? ids[0]], settings: {}, title: null } },
        { uses: "data surface", wide: true, widget: { template: "line", metric_ids: [ids[0]], settings: { window: 12, showTarget: true, showForecast: true }, title: null } },
        { uses: "accent data fontHeading", wide: true, widget: { template: "story", metric_ids: [ids[0]], title: null, settings: { kicker: "{metric}, {period}", headline: "{metric} stands at {latest}", subline: "The latest value, as the Workspace has it", panels: [{ type: "period-bars", metricIds: [ids[0]], measure: "value", periods: 6, highlight: "last", annotations: [{ kind: "ring", anchor: { type: "rule", rule: "max" } }] }] } } },
      ]
    : [];

  const act = (f: () => Promise<unknown>, ok?: string) => start(async () => {
    try { unwrap(await f()); if (ok) toast.success(ok); router.refresh(); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  const open = (query: string) => router.push(`/settings/appearance?${query}#app-content`);

  const colourRow = (key: string, value: string) => (
    <HexRow key={key} control={key} label={contentLabel(key)} value={value} onChange={(v) => setColour(key, v)} pinned={pinned.has(key)} onFollow={() => followAgain(key)} note={causes.find((c) => c.name === key)?.sentence} />
  );
  const SURFACE_KEYS = ["canvas", "surface", "ink", "muted", "rule"] as const;
  const STATUS_KEYS = ["accent", "good", "bad", "band"] as const;

  const jump = [
    { id: "surfaces", label: "Surfaces" }, { id: "status", label: "Highlight" }, { id: "data", label: "Data" }, { id: "slide-colours", label: "Slide colours" },
    { id: "fonts", label: "Fonts" }, { id: "corners", label: "Corners" }, { id: "dark", label: "Dark" }, { id: "slides", label: "Slides" },
  ];
  const groupFor = (key: string) => (SURFACE_KEYS as readonly string[]).includes(key) ? "surfaces" : (STATUS_KEYS as readonly string[]).includes(key) ? "status" : key === "data" ? "data" : key === "fontHeading" ? "fonts" : key === "slides" ? "slides" : "slide-colours";
  // A click on the preview: the nearest part names what draws it; the first is where to change it.
  const pick = (e: React.MouseEvent) => {
    const key = (e.target as Element).closest("[data-uses]")?.getAttribute("data-uses")?.split(" ")[0];
    if (!key) return;
    setMark(key);
    revealIn(controls.current, `[data-group="${groupFor(key)}"]`);
  };

  const picker = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" aria-label={`App Content: ${current.name}`} className="max-w-full min-w-0 gap-2 max-lg:min-h-11 lg:min-w-52" />}>
        <Swatches tokens={current.tokens} />
        <span className="min-w-0 flex-1 truncate text-left">{current.name}</span>
        <ChevronDown aria-hidden className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-96 min-w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>This Workspace</DropdownMenuLabel>
          {data.themes.map((x) => <ThemeItem key={x.id} href={`/settings/appearance?id=${x.id}#app-content`} on={x.id === current.id && !standardKey} name={x.name} tokens={x.tokens} note={x.is_default ? "team default" : null} />)}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Standard App Content</DropdownMenuLabel>
          {STANDARD_THEMES.map((x) => <ThemeItem key={x.key} href={`/settings/appearance?standard=${x.key}#app-content`} on={x.key === standardKey} name={x.name} tokens={x.tokens} note={null} />)}
        </DropdownMenuGroup>
        {manages && <><DropdownMenuSeparator /><DropdownMenuItem onClick={() => setImporting(true)} className="max-lg:min-h-11"><Upload aria-hidden />Import an App Content file</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" className="size-11 p-0 lg:size-8" />}><Ellipsis aria-hidden /><span className="sr-only">More for {current.name}</span></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        {can && !current.is_default && <DropdownMenuItem disabled={pending} className="max-lg:min-h-11" onClick={() => act(async () => {
          // A look that shows a Pack's logo asks once: the team default dresses what the Workspace sends.
          const from = unwrap(await themeLogoSource(current.id));
          const kit = from?.pack ?? "";
          if (from && !(await confirm({ title: `Make ${current.name} the team default?`, description: `This App Content shows ${from.author || "the author"}’s logo, from the Starter Kit ${kit}. The team default also dresses your emails, forms, View Link pages and Slack messages.`, confirmLabel: "Make team default" }))) return;
          unwrap(await setDefaultTheme(current.id));
          toast.success(`${current.name} is now the team default`);
        })}><Star aria-hidden />Make team default</DropdownMenuItem>}
        {can && <DropdownMenuItem disabled={pending} className="max-lg:min-h-11" onClick={() => act(async () => { const id = unwrap(await duplicateTheme(current.id)); open(`id=${id}`); })}><Copy aria-hidden />Duplicate</DropdownMenuItem>}
        <DropdownMenuItem className="max-lg:min-h-11" onClick={() => downloadTheme(draft.name, draft.tokens, draft.slides)}><FileDown aria-hidden />Export as file</DropdownMenuItem>
        {!standardKey && <DropdownMenuItem className="max-lg:min-h-11" onClick={() => setVersions(true)}><GitBranch aria-hidden />Versions</DropdownMenuItem>}
        {can && !current.is_default && <DropdownMenuItem disabled={pending} variant="destructive" className="max-lg:min-h-11" onClick={async () => { if (await confirm({ title: `Delete ${current.name}?`, description: "Dashboards and decks that use it switch to the team default.", confirmLabel: "Delete" })) act(async () => { unwrap(await deleteTheme(current.id)); router.push("/settings/appearance?tab=content#app-content"); }); }}><Trash2 aria-hidden />Delete</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const body = (
    <>
      <JumpBar items={jump} onJump={(id) => revealIn(controls.current, `[data-group="${id}"]`)} />
      {standardKey && <p className="border-b border-border px-3 py-3 text-xs text-muted-foreground">{STANDARD_THEMES.find((x) => x.key === standardKey)?.about} Add it to this Workspace to use and change it.</p>}
      {!manages && <p className="border-b border-border px-3 py-3 text-xs text-muted-foreground">Only Owners and Admins change App Content. You can pick one for your dashboards and decks.</p>}
      <fieldset disabled={!can} className="min-w-0">
        {can && (
          <div className="border-b border-border px-3 py-3">
            <label className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-sm">Name<Input value={name} onChange={(e) => setName(e.target.value)} className="h-11 max-lg:text-base lg:h-9" /></label>
          </div>
        )}
        <ControlGroup id="surfaces" label="Surfaces and text">{SURFACE_KEYS.map((k) => colourRow(k, t[k]))}</ControlGroup>
        <ControlGroup id="status" label="Highlight and status">{STATUS_KEYS.map((k) => colourRow(k, t[k]))}</ControlGroup>
        <ControlGroup id="data" label="Data colours">{t.data.map((c, i) => colourRow(`data.${i}`, c))}</ControlGroup>
        <ControlGroup id="slide-colours" label="On slides">
          <div role="group" aria-label="Colours of Slide Elements" className="flex flex-col gap-2">
            {SLIDE_COLOURS.map((c) => (
              <HexRow key={c.key} control={c.key} label={c.label} value={t[c.key] ?? slideTones(t)[c.tone].toUpperCase()} onChange={(v) => set(c.key, v)}
                extra={t[c.key] ? <Button type="button" variant="ghost" onClick={() => setT((x) => { const rest = { ...x }; delete rest[c.key]; return rest; })} aria-label={`${c.label}: back to automatic`} className="h-11 px-1.5 text-xs text-muted-foreground lg:h-8">Auto</Button> : null} />
            ))}
          </div>
        </ControlGroup>
        <ControlGroup id="fonts" label="Fonts">
          {(["fontHeading", "fontBody", "fontFigures"] as const).map((k) => <FontChooser key={k} label={k === "fontHeading" ? "Headlines" : k === "fontBody" ? "Text" : "Figures"} value={t[k]} onChange={(v) => set(k, v as FontId)} />)}
          {teamFonts && <p className="text-xs text-muted-foreground">Dashboards, emails and the form link use the team default fonts ({teamFonts.name}) in place of these.</p>}
        </ControlGroup>
        <ControlGroup id="corners" label="Corners and cards">
          <SizeRow label="Corners" max={16} value={t.radius} onChange={(n) => set("radius", n)} />
          <label className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-sm">Cards
            <NativeSelect aria-label="Cards" value={t.cards === "plain" ? "plain" : "flat"} onChange={(e) => set("cards", e.target.value as ThemeTokens["cards"])} className="h-11 w-full lg:h-9">
              <option value="flat">Hairline and soft shadow</option>
              <option value="plain">Plain, no edge</option>
            </NativeSelect>
          </label>
        </ControlGroup>
        <ControlGroup id="dark" label="In a dark Appearance">
          <NativeSelect aria-label="In a dark Appearance" value={t.appearance === "fixed" ? "fixed" : "follow"} onChange={(e) => setT((x) => { const rest = { ...x }; delete rest.appearance; return e.target.value === "fixed" ? { ...rest, appearance: "fixed" } : rest; })} className="h-11 w-full lg:h-9">
            <option value="follow">Follows the viewer&rsquo;s Appearance</option>
            <option value="fixed">Always as designed</option>
          </NativeSelect>
          <p className="text-xs text-muted-foreground">
            {!darkVariant ? "These colours are dark already, so it looks the same in every Appearance."
              : t.appearance === "fixed" ? "Dashboards and decks in this look the same for everyone. Present mode, Snapshots and View Links always do."
              : darkVariant.source === "designed" ? "The dark variant was designed with it."
              : darkVariant.source === "derived" ? "The dark variant is worked out from the colours above and checked for contrast."
              : "The colours above could not be made readable on a dark ground, so Ziffr Dark's colours are used."}
          </p>
        </ControlGroup>
        <ControlGroup id="slides" label="Slides and logo"><SlidesEditor s={slides} onChange={(s) => { setMark("slides"); setSlides(s); }} /></ControlGroup>
        {can && (
          <div className="border-b border-border px-3 py-3">
            <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-0"><Checkbox checked={sync} onCheckedChange={(on) => { setSync(on === true); setMoved([]); }} />Keep matching colours in step</label>
            {sync && moved.length > 0 && <p role="status" className="mt-1 text-xs text-muted-foreground">Moved with it: {moved.slice(0, 6).join(", ")}{moved.length > 6 ? ` and ${moved.length - 6} more` : ""}.</p>}
          </div>
        )}
      </fieldset>
      {/* The team's, not the shown look's. The core checks who may. */}
      {manages && (
        <section aria-label="Team default fonts" data-group="team-fonts" className="flex flex-col gap-2 px-3 py-3">
          <h3 className="text-sm font-semibold">Team default fonts</h3>
          <FontsPicker stacked value={data.teamFontSet ?? null} tokens={undefined} onChange={setDefaultFontSet} />
          <p className="text-xs text-muted-foreground">For dashboards with no fonts of their own, emails and the form link, whichever App Content is in use.</p>
        </section>
      )}
    </>
  );

  const marked = mark && /^[A-Za-z]+$/.test(mark) ? mark : null;
  const preview = (
    <div data-preview="" role="group" aria-label="Preview" onClick={pick} className="flex cursor-pointer flex-col gap-4 p-3 lg:p-5">
      {marked && <style>{`[data-preview] [data-uses~="${marked}"]{outline:2px solid var(--ring);outline-offset:2px}`}</style>}
      {/* The same ThemeScope, slide and widgets a dashboard or deck draws with; the draft reaches nothing else. */}
      <ThemeScope theme={draft} scheme={dark ? "dark" : "designed"} className="desk pointer-events-none mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-4 rounded-[var(--radius-card)] border border-border p-3 [&_[data-uses]]:pointer-events-auto">
        {/* Two dashboard cards, then a slide, then the wide cards: a dashboard and a slide are both in view at once. */}
        <div data-uses="canvas ink muted rule surface radius cards fontBody fontFigures" className="grid min-w-0 gap-3 sm:grid-cols-2">
          {samples.map((s, i) => (
            <div key={i} data-uses={s.uses} className={cn("min-w-0 [&>*]:pointer-events-none", s.wide ? "order-2 h-72 sm:col-span-2" : "h-40 max-sm:h-56")}>
              <WidgetFrame widget={s.widget} data={data} targets={[]} />
            </div>
          ))}
          <div data-uses="cover coverText coverAccent soft slides fontHeading" className="order-1 mx-auto w-full min-w-0 max-w-md sm:col-span-2"><SlidePreview design={slideDesign(dark ? { ...draft, tokens: tokensForViewer(draft.tokens, true) } : draft)!} /></div>
        </div>
      </ThemeScope>
      <div data-uses="accent" className="mx-auto w-full max-w-2xl [&>*]:pointer-events-none"><EmailPreview theme={draft} teamFontSet={data.teamFontSet} workspaceName={workspaceName} /></div>
    </div>
  );

  return (
    <div className="min-w-0">
      {dialog}
      <EditorFrame
        controlsRef={controls}
        toolbar={<>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 max-sm:basis-full">
            {picker}
            {!standardKey && current.is_default && <span className="text-xs text-muted-foreground">team default</span>}
            {standardKey && manages && <Button type="button" size="sm" className="max-lg:min-h-11" disabled={pending} onClick={() => act(async () => { const id = unwrap(await addStandardTheme(standardKey)); open(`id=${id}`); }, `${current.name} added to this Workspace`)}><Plus aria-hidden />Add to this Workspace</Button>}
          </div>
          {darkVariant && <PreviewSwitch label="Preview as" value={previewDark} onChange={setPreviewDark} options={[{ id: "designed", label: "As designed" }, { id: "dark", label: "In dark" }]} />}
          {menu}
        </>}
        controls={body}
        preview={preview}
        bar={can ? <>
          <div role="status" className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm max-sm:basis-full">
            {causes.length > 0 ? <>
              <span>{fixNote ?? `${causes.length === 1 ? "One colour" : `${causes.length} colours`} may be hard to read. You can still save.`}</span>
              <Button type="button" variant="outline" size="sm" onClick={fix} className="max-lg:min-h-11"><Sparkles aria-hidden />Fix it for me</Button>
              {before && <Button type="button" variant="ghost" size="sm" onClick={undo} className="max-lg:min-h-11"><Undo2 aria-hidden />Undo this change</Button>}
            </> : <span className="text-muted-foreground">{dirty ? "Unsaved changes" : "All saved"}</span>}
          </div>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => void reset()} className="max-lg:min-h-11">Reset to Ziffr&apos;s</Button>
          <Button type="button" variant="outline" disabled={pending || !dirty} onClick={discard} className="max-lg:min-h-11">Discard</Button>
          <Button type="button" disabled={pending || !dirty || !name.trim()} onClick={() => act(() => saveTheme(current.id, name, t, slides), "App Content saved")} className="max-lg:min-h-11">Save App Content</Button>
        </> : undefined}
      />

      {importing && <ImportDialog onClose={() => setImporting(false)} onImported={(id) => { setImporting(false); toast.success("App Content imported"); open(`id=${id}`); router.refresh(); }} />}
      {versions && (
        <Dialog open onOpenChange={(o) => { if (!o) setVersions(false); }}>
          <DialogContent size="lg">
            <DialogTitle className="sr-only">Versions of {current.name}</DialogTitle>
            <VersionsPanel type="theme" id={current.id} people={data.people} onRestored={() => router.refresh()} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** A colour of a Theme: the field takes a six-digit hex value and hands it on once it is whole. */
function HexRow({ value, onChange, ...rest }: Omit<React.ComponentProps<typeof ColourRow>, "swatch">) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div onBlur={() => setTyped(null)}>
      <ColourRow {...rest} swatch={value} value={typed ?? value} onChange={(v) => {
        const hex = v.startsWith("#") ? v : `#${v}`;
        if (/^#[0-9a-f]{6}$/i.test(hex)) { setTyped(null); onChange(hex.toUpperCase()); } else setTyped(v);
      }} />
    </div>
  );
}

/** A Theme's four colours side by side. */
function Swatches({ tokens }: { tokens: ThemeTokens }) {
  return (
    <span aria-hidden className="flex shrink-0 overflow-hidden rounded-[3px] shadow-[0_0_0_1px_var(--border)]">
      {[tokens.surface, tokens.ink, tokens.accent, tokens.data[0]].map((c, i) => <span key={i} className="block size-3.5" style={{ background: c }} />)}
    </span>
  );
}

/** One Theme in the list: its four colours, its name and what else is worth saying about it. */
function ThemeItem({ href, on, name, tokens, note }: { href: string; on: boolean; name: string; tokens: ThemeTokens; note: string | null }) {
  return (
    <DropdownMenuItem render={<Link href={href} aria-current={on ? "page" : undefined} />} className={cn("gap-2 max-lg:min-h-11", on && "bg-accent font-medium")}>
      <Swatches tokens={tokens} />
      <span className="flex-1">{name}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </DropdownMenuItem>
  );
}

/** Importing an App Content file: checked as it is pasted, then again by the core on the server, whatever this page checked. */
function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (id: number) => void }) {
  const [text, setText] = useState("");
  const [refused, setRefused] = useState<Problem[] | null>(null);
  const [busy, run] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const check = useMemo(() => (text.trim() ? checkThemeFile(text) : null), [text]);
  const problems = refused ?? (check && !check.ok ? check.problems : []);
  const read = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > THEME_FILE_LIMITS.bytes) { toast.error(`That file is ${f.size.toLocaleString("en")} bytes; an App Content file has at most ${THEME_FILE_LIMITS.bytes.toLocaleString("en")}.`); return; }
    const content = await f.text();
    setRefused(null);
    setText(content);
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="lg">
        <DialogTitle>Import an App Content file</DialogTitle>
        <p className="text-sm text-muted-foreground">Paste the file or upload it. It holds colours, fonts and slide settings only, never a logo or an image; set those after importing.</p>
        <Textarea aria-label="The App Content file" value={text} onChange={(e) => { setRefused(null); setText(e.target.value); }} rows={10} spellCheck={false} className="font-mono text-xs" placeholder='{ "format": "ziffr.theme/1", … }' />
        {problems.length > 0 && (
          <ul aria-live="polite" className="space-y-0.5 text-xs text-destructive">
            {problems.slice(0, 20).map((p, i) => <li key={i}>{p.line ? `Line ${p.line}: ` : ""}{p.path ? <code>{p.path}</code> : null}{p.path ? " " : ""}{p.message}</li>)}
            {problems.length > 20 && <li>…and {problems.length - 20} more.</li>}
          </ul>
        )}
        {check?.ok && <p aria-live="polite" className="text-xs text-muted-foreground">“{check.value.name}” passes the checks.</p>}
        <div className="flex gap-2">
          <input ref={picker} type="file" accept="application/json,.json" className="hidden" onChange={(e) => read(e.target.files?.[0])} />
          <Button type="button" variant="outline" size="sm" onClick={() => picker.current?.click()}><Upload aria-hidden /> Upload a file</Button>
          <Button type="button" size="sm" disabled={!check?.ok || busy} onClick={() => run(async () => {
            const res = await importTheme(text);
            if (isActionError(res)) toast.error("Not done", { description: res.error });
            else if (res.ok) onImported(res.id);
            else setRefused(res.problems);
          })}><Plus aria-hidden /> Add to the Workspace</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
