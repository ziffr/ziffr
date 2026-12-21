"use client";
// App Content (GLOSSARY: Theme, App Content; spec 0121, ticket #3240): pick one on the left, change it in the panel at the side (at
// the bottom on a phone) and see real widgets wear it. The same panel and calm contrast help as the App Look editor.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Copy, FileDown, GitBranch, Pencil, Pin, Plus, Sparkles, Star, Trash2, Undo2, Upload } from "lucide-react";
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
import { FONTS, slideDesign, slideTones } from "@ziffr/core/themes";
import { darkOf, tokensForViewer } from "@ziffr/core/theme-dark";
import { SlidePreview, SlidesEditor } from "./slides-editor";
import { EmailPreview } from "./email-preview";
import type { CanvasData, FontId, Theme, ThemeSlides, ThemeTokens } from "@ziffr/core/types";
import { cn } from "@/lib/utils";
import { LookGroupSection, LookPanel } from "@/components/look-editor-panel";
import { contentCauses, contentLabel, contentNotes, fixContent, keepContentInStep, withColour } from "@/lib/app-content-draft";
import { useConfirm } from "@/components/confirm-dialog";
import { NativeSelect } from "@/components/ui/native-select";

// The colours only Slide Elements use (spec 0057), each with the tone it stands for while a Theme names none.
const SLIDE_COLOURS = [
  { key: "cover", tone: "cover", label: "Cover" },
  { key: "coverText", tone: "cover-text", label: "Cover text" },
  { key: "coverAccent", tone: "cover-accent", label: "Cover accent" },
  { key: "soft", tone: "soft", label: "Soft accent" },
] as const;

/** App Content (GLOSSARY: Theme): the Workspace's own looks for what Ziffr draws for others, Ziffr's standard ones to add, and files to import and export. Whoever may change them edits in a panel at the side (at the bottom on a phone) over real widgets, which wear every change as it is made. `standardKey` is set when a standard look is being looked at before it is added. */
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
  // Closed until asked for: this is one section of the Appearance page, so the panel must not cover it on a visit.
  const [panelOpen, setPanelOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(["surfaces"]));
  // Matching colours move together while this is on; a colour set by hand is "pinned" and never moves on its own.
  const [sync, setSync] = useState(true);
  const [pinned, setPinned] = useState<ReadonlySet<string>>(() => new Set());
  const [moved, setMoved] = useState<string[]>([]);
  const [fixNote, setFixNote] = useState<string | null>(null);
  // The colours as they were before the last change by hand, for "Undo this change".
  const [before, setBefore] = useState<ThemeTokens | null>(null);
  const [importing, setImporting] = useState(false);
  // The preview as designed, or in the dark variant (#583): what a viewer in a dark Appearance sees.
  const [previewDark, setPreviewDark] = useState(false);
  const darkVariant = darkOf(t);
  const teamFonts = fontSet(data.teamFontSet);
  const dirty = name !== current.name || JSON.stringify(t) !== JSON.stringify(current.tokens) || JSON.stringify(slides) !== JSON.stringify(current.slides);
  const set = <K extends keyof ThemeTokens>(k: K, v: ThemeTokens[K]) => setT((x) => ({ ...x, [k]: v }));
  const draft: Theme = { ...current, name, tokens: t, slides };
  // The advice only advises: a Theme has always saved as written, and the core cleans what arrives.
  const causes = useMemo(() => contentCauses(contentNotes(t), pinned), [t, pinned]);

  const resetMarks = () => { setPinned(new Set()); setMoved([]); setFixNote(null); setBefore(null); };
  /** A colour typed or picked by hand: pinned; with the switch on, the colours that would otherwise fail follow it. */
  const setColour = (key: string, v: string) => {
    const nextPinned = new Set(pinned).add(key);
    const next = withColour(t, key, v);
    setBefore(t); setPinned(nextPinned); setFixNote(null);
    if (sync) { const r = keepContentInStep(next, nextPinned); setT(r.tokens); setMoved(r.moved.filter((l) => l !== contentLabel(key))); } else { setT(next); setMoved([]); }
  };
  const followAgain = (key: string) => {
    const nextPinned = new Set(pinned); nextPinned.delete(key);
    setPinned(nextPinned);
    if (sync) { const r = keepContentInStep(t, nextPinned); setT(r.tokens); setMoved(r.moved); }
  };
  const fix = () => {
    const fixed = fixContent(t, pinned);
    if (!fixed) { setFixNote("I could not find a shade that works. Use Undo this change."); return; }
    setBefore(t); setT(fixed); setFixNote(null); setMoved([]);
  };
  const undo = () => { if (before) { setT(before); setBefore(null); setMoved([]); setFixNote(null); } };
  const discard = () => { setT(current.tokens); setSlides(current.slides); setName(current.name); resetMarks(); };
  // A save or a restored Version brings a newer Theme: the draft starts again from it, and an open panel stays open.
  const [seen, setSeen] = useState(current.updated_at);
  if (seen !== current.updated_at) { setSeen(current.updated_at); setVersions(false); discard(); }
  const closePanel = async () => {
    if (dirty && !(await confirm({ title: "Close without saving?", description: "Your changes to this App Content are lost.", confirmLabel: "Close without saving" }))) return;
    discard(); setPanelOpen(false);
  };
  useEffect(() => {
    if (!panelOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[role=dialog]")) void closePanel(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  // Real widgets with real numbers, so App Content is judged on what it will actually show.
  // Metrics with values come first: a sample with none shows "No values to show yet" and a story its raw {placeholders}.
  const withValues = data.metrics.filter((m) => (data.series[m.slug] ?? []).length > 0);
  const ids = [...withValues, ...data.metrics.filter((m) => !withValues.includes(m))].slice(0, 3).map((m) => m.id);
  const samples: FrameWidget[] = ids.length
    ? [
        { template: "number", metric_ids: [ids[0]], settings: { window: 12 }, title: null },
        { template: "gauge", metric_ids: [ids[2] ?? ids[0]], settings: {}, title: null },
        { template: "line", metric_ids: [ids[0]], settings: { window: 12, showTarget: true, showForecast: true }, title: null },
        { template: "story", metric_ids: [ids[0]], title: null, settings: { kicker: "{metric}, {period}", headline: "{metric} stands at {latest}", subline: "The latest value, as the Workspace has it", panels: [{ type: "period-bars", metricIds: [ids[0]], measure: "value", periods: 6, highlight: "last", annotations: [{ kind: "ring", anchor: { type: "rule", rule: "max" } }] }] } },
      ]
    : [];

  const act = (f: () => Promise<unknown>, ok?: string) => start(async () => {
    try { unwrap(await f()); if (ok) toast.success(ok); router.refresh(); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });

  const colourRow = (key: string, label: string, value: string, fallbackAuto?: () => void) => (
    <div key={key} data-colour={key} className="flex flex-col gap-1 rounded-[var(--radius-control)] p-1.5">
      <label className="flex items-center gap-2.5">
        <input type="color" aria-label={label} value={value.toLowerCase()} onChange={(e) => setColour(key, e.target.value.toUpperCase())} className="h-11 w-11 shrink-0 cursor-pointer rounded-[var(--radius-control)] border border-input bg-card p-0.5" />
        <span className="text-sm font-medium">{label}</span>
      </label>
      {pinned.has(key) && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Pin aria-hidden className="size-3" />Set by you. Matching colours leave it alone.
          <Button type="button" variant="ghost" size="sm" onClick={() => followAgain(key)} className="min-h-11 px-2 text-xs">Follow again<span className="sr-only"> ({label})</span></Button></p>
      )}
      {fallbackAuto && <Button type="button" variant="ghost" size="sm" onClick={fallbackAuto} className="min-h-11 self-start px-2 text-xs text-muted-foreground">{label}: back to automatic</Button>}
      {causes.filter((c) => c.name === key).map((c) => <p key={c.name} role="status" className="text-xs text-foreground">{c.sentence}</p>)}
    </div>
  );
  const flagFor = (keys: string[]) => (causes.some((c) => keys.includes(c.name)) ? "has a colour to check" : null);
  const toggle = (id: string) => setOpenGroups((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const SURFACE_KEYS = ["canvas", "surface", "ink", "muted", "rule"] as const;
  const STATUS_KEYS = ["accent", "good", "bad", "band"] as const;
  const dataKeys = t.data.map((_, i) => `data.${i}`);

  const panel = can && panelOpen && (
    <LookPanel
      label="Edit App Content"
      onClose={() => void closePanel()}
      footer={<div className="flex w-full items-center gap-2">
        <Button type="button" disabled={pending || !dirty || !name.trim()} onClick={() => act(() => saveTheme(current.id, name, t, slides), "App Content saved")} className="min-h-11 flex-1">Save App Content</Button>
        <Button type="button" variant="outline" onClick={() => void closePanel()} className="min-h-11">Close</Button>
      </div>}
    >
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Name</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} className="h-11 md:h-9" />
      </label>
      {causes.length > 0 && (
        <div role="status" className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-muted p-3 text-sm">
          <p className="font-medium">Some text may be hard to read with these colours. You can still save.</p>
          <ul className="list-disc pl-5">{causes.map((c) => <li key={c.name}>{c.sentence}</li>)}</ul>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!before} onClick={undo} className="min-h-11"><Undo2 aria-hidden />Undo this change</Button>
            <Button type="button" onClick={fix} className="min-h-11"><Sparkles aria-hidden />Fix it for me</Button>
          </div>
          {fixNote && <p>{fixNote}</p>}
          <details className="text-xs text-muted-foreground">
            <summary className="min-h-11 cursor-pointer py-3">Details</summary>
            <ul className="list-disc pl-5">{causes.flatMap((c) => c.details).map((d, i) => <li key={i}>{d}</li>)}</ul>
          </details>
        </div>
      )}
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={sync} onChange={(e) => { setSync(e.target.checked); setMoved([]); }} className="size-5" />Keep matching colours in step</label>
      {sync && moved.length > 0 && <p role="status" className="text-xs text-muted-foreground">Moved with it: {moved.slice(0, 6).join(", ")}{moved.length > 6 ? ` and ${moved.length - 6} more` : ""}.</p>}
      <LookGroupSection label="Surfaces and text" hint="Behind the cards, the cards, and the writing and lines on them." open={openGroups.has("surfaces")} flag={flagFor([...SURFACE_KEYS])} onToggle={() => toggle("surfaces")}>
        {SURFACE_KEYS.map((k) => colourRow(k, contentLabel(k), t[k]))}
      </LookGroupSection>
      <LookGroupSection label="Highlight and status" hint="The accent, good and bad values, and the target band." open={openGroups.has("status")} flag={flagFor([...STATUS_KEYS])} onToggle={() => toggle("status")}>
        {STATUS_KEYS.map((k) => colourRow(k, contentLabel(k), t[k]))}
      </LookGroupSection>
      <LookGroupSection label="Data colours" hint="The colours of lines and bars, in order. The first is for a single series." open={openGroups.has("data")} flag={flagFor(dataKeys)} onToggle={() => toggle("data")}>
        {dataKeys.map((k, i) => colourRow(k, contentLabel(k), t.data[i]))}
      </LookGroupSection>
      <LookGroupSection label="On slides" hint="For cover panels and pale accents on slides. Until you set one, it is worked out from the colours above." open={openGroups.has("slide-colours")} onToggle={() => toggle("slide-colours")}>
        <div role="group" aria-label="Colours of Slide Elements" className="flex flex-col">
          {SLIDE_COLOURS.map((c) => (
            <div key={c.key} className="flex items-center gap-1 p-1.5">
              <label className="flex min-w-0 flex-1 items-center gap-2.5">
                <input type="color" aria-label={c.label} value={(t[c.key] ?? slideTones(t)[c.tone]).toLowerCase()} onChange={(e) => set(c.key, e.target.value.toUpperCase())} className="h-11 w-11 shrink-0 cursor-pointer rounded-[var(--radius-control)] border border-input bg-card p-0.5" />
                <span className="text-sm font-medium">{c.label}</span>
              </label>
              {t[c.key] && <Button type="button" variant="ghost" size="sm" onClick={() => setT((x) => { const rest = { ...x }; delete rest[c.key]; return rest; })} aria-label={`${c.label}: back to automatic`} className="min-h-11 px-2 text-xs text-muted-foreground">Auto</Button>}
            </div>
          ))}
        </div>
      </LookGroupSection>
      <LookGroupSection label="Fonts" hint="One per row: a font's name has to be read in full." open={openGroups.has("fonts")} onToggle={() => toggle("fonts")}>
        <div className="grid gap-2 p-1.5">
          {(["fontHeading", "fontBody", "fontFigures"] as const).map((k) => (
            <label key={k} className="block">
              <span className="mb-1 block text-sm font-medium">{k === "fontHeading" ? "Headlines" : k === "fontBody" ? "Text" : "Figures"}</span>
              <NativeSelect value={t[k]} onChange={(e) => set(k, e.target.value as FontId)} className="h-11 w-full md:h-9">
                {Object.entries(FONTS).map(([id, f]) => <option key={id} value={id}>{f.label}</option>)}
              </NativeSelect>
            </label>
          ))}
          {teamFonts && <p className="text-xs text-muted-foreground">Dashboards, emails and the form link use the team default fonts ({teamFonts.name}) in place of these.</p>}
        </div>
      </LookGroupSection>
      <LookGroupSection label="Corners and cards" hint="How round things are, and how a card is drawn." open={openGroups.has("corners")} onToggle={() => toggle("corners")}>
        <div className="grid gap-3 p-1.5">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Corners, <span className="fig">{t.radius}</span> px</span>
            <input type="range" min={0} max={16} value={t.radius} onChange={(e) => set("radius", Number(e.target.value))} className="h-11 w-full accent-[var(--foreground)]" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Cards</span>
            <NativeSelect value={t.cards === "plain" ? "plain" : "flat"} onChange={(e) => set("cards", e.target.value as ThemeTokens["cards"])} className="h-11 w-full md:h-9">
              <option value="flat">Hairline and soft shadow</option>
              <option value="plain">Plain, no edge</option>
            </NativeSelect>
          </label>
        </div>
      </LookGroupSection>
      <LookGroupSection label="In a dark Appearance" hint="What a viewer in a dark Appearance sees." open={openGroups.has("dark")} onToggle={() => toggle("dark")}>
        <div className="p-1.5">
          <NativeSelect aria-label="In a dark Appearance" value={t.appearance === "fixed" ? "fixed" : "follow"} onChange={(e) => setT((x) => { const rest = { ...x }; delete rest.appearance; return e.target.value === "fixed" ? { ...rest, appearance: "fixed" } : rest; })} className="h-11 w-full md:h-9">
            <option value="follow">Follows the viewer&rsquo;s Appearance</option>
            <option value="fixed">Always as designed</option>
          </NativeSelect>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {!darkVariant ? "These colours are dark already, so it looks the same in every Appearance."
              : t.appearance === "fixed" ? "Dashboards and decks in this look the same for everyone. Present mode, Snapshots and View Links always do."
              : darkVariant.source === "designed" ? "The dark variant was designed with it."
              : darkVariant.source === "derived" ? "The dark variant is worked out from the colours above and checked for contrast."
              : "The colours above could not be made readable on a dark ground, so Ziffr Dark's colours are used."}
          </p>
        </div>
      </LookGroupSection>
      <LookGroupSection label="Slides" hint="What every slide of a deck shows." open={openGroups.has("slides")} onToggle={() => toggle("slides")}>
        <div className="p-1.5"><SlidesEditor s={slides} onChange={setSlides} /></div>
      </LookGroupSection>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={!dirty} onClick={discard} className="min-h-11"><Undo2 aria-hidden />Undo my changes</Button>
      </div>
    </LookPanel>
  );

  return (
    // Room for the panel beside (or above, on a phone) so it never hides the preview it is editing.
    <div className={cn("grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]", panel && "max-sm:pb-[min(50dvh,var(--overlay-sheet-height))] sm:pr-[min(var(--overlay-sheet),100vw)]")}>
      {dialog}
      {panel}
      {/* The team's, not the shown look's, so it stands above both columns. The core checks who may. */}
      {manages && (
        <section aria-label="Team default fonts" className="max-w-md space-y-1 lg:col-span-2">
          <FontsPicker value={data.teamFontSet ?? null} tokens={undefined} onChange={setDefaultFontSet} />
          <p className="text-xs text-muted-foreground">The team default, whichever App Content is in use: for dashboards with no fonts of their own, emails and the form link.</p>
        </section>
      )}
      <nav aria-label="App Content" className="space-y-1">
        {data.themes.map((x) => (
          <ThemeLink key={x.id} href={`/settings/appearance?id=${x.id}#app-content`} on={x.id === current.id && !standardKey} name={x.name} tokens={x.tokens}>
            {x.is_default && <span className="text-xs text-muted-foreground">team default</span>}
          </ThemeLink>
        ))}
        {manages && <Button type="button" variant="outline" size="sm" className="mt-2 min-h-11 w-full justify-start" onClick={() => setImporting(true)}><Upload aria-hidden /> Import an App Content file</Button>}
        {!manages && <p className="px-2.5 pt-2 text-xs text-muted-foreground">Only owners and admins of the workspace change App Content. You can pick one for your dashboards and decks.</p>}
        <h2 className="px-2.5 pt-4 text-xs font-medium text-muted-foreground">Standard App Content</h2>
        {STANDARD_THEMES.map((x) => (
          <ThemeLink key={x.key} href={`/settings/appearance?standard=${x.key}#app-content`} on={x.key === standardKey} name={x.name} tokens={x.tokens} />
        ))}
      </nav>

      <div className="min-w-0 space-y-3">
        {standardKey && (
          <div className="space-y-2 rounded-[var(--radius-control)] border border-border p-3 text-xs">
            <p>{STANDARD_THEMES.find((x) => x.key === standardKey)?.about}</p>
            <p className="text-muted-foreground">Standard App Content comes with Ziffr. Add it to this Workspace to pick it for dashboards and decks, and to change it.</p>
            {manages && <Button type="button" size="sm" disabled={pending} onClick={() => act(async () => { const id = unwrap(await addStandardTheme(standardKey)); router.push(`/settings/appearance?id=${id}#app-content`); }, `${current.name} added to this Workspace`)}><Plus aria-hidden /> Add to this Workspace</Button>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1">
          {can && !panelOpen && <Button type="button" size="sm" className="min-h-11" onClick={() => setPanelOpen(true)}><Pencil aria-hidden /> Edit App Content<span className="sr-only"> ({current.name})</span></Button>}
          {can && !current.is_default && <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={pending} onClick={() => act(async () => {
            // A look that shows a Pack's logo asks once: the team default dresses what the Workspace sends.
            const from = unwrap(await themeLogoSource(current.id));
            const kit = from?.pack ?? "";
            if (from && !(await confirm({ title: `Make ${current.name} the team default?`, description: `This App Content shows ${from.author || "the author"}’s logo, from the Starter Kit ${kit}. The team default also dresses your emails, forms, View Link pages and Slack messages.`, confirmLabel: "Make team default" }))) return;
            unwrap(await setDefaultTheme(current.id));
            toast.success(`${current.name} is now the team default`);
          })}><Star aria-hidden /> Make team default</Button>}
          {can && <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={pending} onClick={() => act(async () => { const id = unwrap(await duplicateTheme(current.id)); router.push(`/settings/appearance?id=${id}#app-content`); })}><Copy aria-hidden /> Duplicate</Button>}
          <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => downloadTheme(draft.name, draft.tokens, draft.slides)}><FileDown aria-hidden /> Export as file</Button>
          {!standardKey && <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => setVersions(true)}><GitBranch aria-hidden /> Versions</Button>}
          {can && !current.is_default && <Button type="button" variant="ghost" size="sm" className="min-h-11 text-destructive" disabled={pending} onClick={async () => { if (await confirm({ title: `Delete ${current.name}?`, description: "Dashboards and decks that use it switch to the team default.", confirmLabel: "Delete" })) act(async () => { unwrap(await deleteTheme(current.id)); router.push("/settings/appearance#app-content"); }); }}><Trash2 aria-hidden /> Delete</Button>}
        </div>
        {darkVariant && (
          <div role="group" aria-label="Preview as" className="flex w-fit gap-0.5 rounded-[var(--radius-control)] border border-border p-0.5 text-xs">
            <Button type="button" size="sm" variant={previewDark ? "ghost" : "secondary"} aria-pressed={!previewDark} onClick={() => setPreviewDark(false)} className="min-h-11 text-xs">As designed</Button>
            <Button type="button" size="sm" variant={previewDark ? "secondary" : "ghost"} aria-pressed={previewDark} onClick={() => setPreviewDark(true)} className="min-h-11 text-xs">In a dark Appearance</Button>
          </div>
        )}
        {/* The same ThemeScope and widgets a dashboard or deck draws with; the panel's draft reaches nothing else. */}
        <ThemeScope theme={draft} scheme={previewDark ? "dark" : "designed"} className="desk min-w-0 space-y-4 rounded-[var(--radius-card)] p-4" aria-label="Preview">
          <SlidePreview design={slideDesign(previewDark ? { ...draft, tokens: tokensForViewer(draft.tokens, true) } : draft)!} />
          <div className="grid gap-4 sm:grid-cols-2">
            {samples.map((w, i) => (
              <div key={i} className={cn(i >= 2 ? "h-80 sm:col-span-2" : "h-52")}>
                <WidgetFrame widget={w} data={data} targets={[]} />
              </div>
            ))}
          </div>
        </ThemeScope>
      </div>
      <div className="lg:col-start-2"><EmailPreview theme={draft} teamFontSet={data.teamFontSet} workspaceName={workspaceName} /></div>

      {importing && <ImportDialog onClose={() => setImporting(false)} onImported={(id) => { setImporting(false); toast.success("App Content imported"); router.push(`/settings/appearance?id=${id}#app-content`); router.refresh(); }} />}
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

/** One Theme in the list: its four colours, its name and what else is worth saying about it. */
function ThemeLink({ href, on, name, tokens, children }: { href: string; on: boolean; name: string; tokens: ThemeTokens; children?: React.ReactNode }) {
  return (
    <Link href={href} aria-current={on ? "page" : undefined} className={cn("flex min-h-12 items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 text-sm hover:bg-muted", on && "stock font-medium")}>
      <span aria-hidden className="flex overflow-hidden rounded-[3px] shadow-[0_0_0_1px_var(--border)]">
        {[tokens.surface, tokens.ink, tokens.accent, tokens.data[0]].map((c, i) => <span key={i} className="block size-3.5" style={{ background: c }} />)}
      </span>
      <span className="flex-1">{name}</span>
      {children}
    </Link>
  );
}
