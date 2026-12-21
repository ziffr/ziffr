"use client";
// The App tab of Appearance (GLOSSARY: App Look; spec 0121): the Workspace's colours, menu, fonts, corners and logo of
// Ziffr's own screens, edited in the page beside a live picture. SECURITY: the draft reaches only the preview, as the custom
// properties `appLookVars` writes out for a look that passed `validateAppLook` (hex colours, known fonts, px lengths,
// canonical shadows); a draft that fails keeps the last good one and its reasons are shown as text. The core checks who may
// save, again, on the server. The logo is the team default App Content's, so it is saved through `saveTheme`.
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AppWindow, Baseline, ChartColumn, CircleCheck, Ellipsis, FileDown, Image as ImageIcon, ImagePlus, MousePointerClick, PanelLeft, Rows3, Sparkles, SquareRoundCorner, Trash2, Type, Upload } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { saveWorkspaceAppLook } from "@/app/settings-actions";
import { saveTheme } from "@/app/theme-actions";
import { DEFAULT_APP_LOOK, resolveAppLook, validateAppLook, type AppLook } from "@ziffr/core/app-look";
import type { Theme } from "@ziffr/core/types";
import { LOOK_GROUPS, checkDraft, fixLook, groupCauses, keepInStep, type LookVariable } from "@/lib/app-look-draft";
import { readImage } from "@/app/themes/slides-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/confirm-dialog";
import { ColourRow, ControlGroup, EditorFrame, FontChooser, PreviewSwitch, SectionRail, SizeRow, revealIn, useLeaveGuard } from "@/components/look-editor-kit";
import { AppScreenPreview } from "./app-preview";

const MAX_FILE = 24000;
type Fields = { light: Record<string, string>; dark: Record<string, string> };
const fieldsOf = (look: AppLook | null): Fields => ({ light: { ...(look?.light ?? {}) }, dark: { ...(look?.dark ?? {}) } });
/** What is typed, with the empty fields left out: the input for the validator and what Save sends. */
const inputOf = (f: Fields): Fields => {
  const clean = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v.trim() !== ""));
  return { light: clean(f.light), dark: clean(f.dark) };
};

// The order of the controls: the menu and the logo first, as they are what people ask for.
const GROUP_ORDER = ["sidebar", "logo", "brand", "backgrounds", "text", "borders", "status", "charts", "fonts", "corners"] as const;
const LABELS: Record<string, string> = { sidebar: "Menu", logo: "Logo", brand: "Buttons", backgrounds: "Page", text: "Text", borders: "Lines", status: "Status", charts: "Charts", fonts: "Fonts", corners: "Corners" };
const ICONS: Record<string, typeof Type> = { sidebar: PanelLeft, logo: ImageIcon, brand: MousePointerClick, backgrounds: AppWindow, text: Baseline, borders: Rows3, status: CircleCheck, charts: ChartColumn, fonts: Type, corners: SquareRoundCorner };
const SECTIONS = GROUP_ORDER.map((id) => ({ id, label: LABELS[id], icon: ICONS[id] }));
const MENU_LABELS: Record<string, string> = { "--color-sidebar": "Menu colour", "--color-sidebar-foreground": "Menu text", "--color-sidebar-primary": "Marked item", "--color-sidebar-primary-foreground": "Text on marked", "--color-sidebar-accent": "Hovered item", "--color-sidebar-accent-foreground": "Text on hovered", "--color-sidebar-border": "Menu lines", "--color-sidebar-ring": "Focus in menu" };

/** The editor for Ziffr's own screens. `mayEdit` is Owners and Admins; others see it read-only. `theme` is the team default
 * App Content, which holds the logo (null: the Workspace has none). */
export function AppEditor({ workspace, mayEdit, demo, theme, mayEditTheme, workspaceName }: { workspace: AppLook | null; mayEdit: boolean; demo: boolean; theme: Theme | null; mayEditTheme: boolean; workspaceName: string }) {
  const router = useRouter();
  const [f, setF] = useState<Fields>(() => fieldsOf(workspace));
  const [logo, setLogo] = useState({ url: theme?.slides.logo ?? null, ratio: theme?.slides.logo_ratio ?? null });
  const [mode, setMode] = useState<"light" | "dark">("light");
  const [mark, setMark] = useState<string | null>(null);
  // Matching colours move together while this is on; a colour set by hand is "pinned" and never moves on its own.
  const [sync, setSync] = useState(true);
  const [pinned, setPinned] = useState<ReadonlySet<string>>(() => new Set());
  const [note, setNote] = useState<string | null>(null);
  const [before, setBefore] = useState<Fields | null>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const controls = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const can = mayEdit && !demo;
  const canLogo = can && mayEditTheme && theme !== null;

  const checked = useMemo(() => checkDraft(inputOf(f)), [f]);
  // The preview keeps the last look that passed while the one being typed does not.
  const lastGood = useRef<AppLook>(workspace ?? { light: {}, dark: {} });
  if (checked.ok) lastGood.current = checked.look;
  // A look that only fails contrast is shown as typed, so the person sees what is hard to read.
  const wear = checked.ok ? checked.look : checked.look ?? lastGood.current;
  const causes = useMemo(() => (!checked.ok && checked.look && checked.notes.length ? groupCauses(checked.notes, checked.look, pinned) : []), [checked, pinned]);

  const lookDirty = JSON.stringify(inputOf(f)) !== JSON.stringify(inputOf(fieldsOf(workspace)));
  const logoDirty = logo.url !== (theme?.slides.logo ?? null);
  const dirty = lookDirty || logoDirty;
  useLeaveGuard(dirty, confirm);
  // A save brings a newer look or logo: the draft starts again from it.
  const stamp = JSON.stringify([workspace, theme?.updated_at]);
  const [seen, setSeen] = useState(stamp);
  if (seen !== stamp) { setSeen(stamp); setF(fieldsOf(workspace)); setLogo({ url: theme?.slides.logo ?? null, ratio: theme?.slides.logo_ratio ?? null }); setPinned(new Set()); setNote(null); setBefore(null); }

  const merge = (typed: Fields, synced: Fields): Fields => ({ light: { ...typed.light, ...synced.light }, dark: { ...typed.dark, ...synced.dark } });
  // A colour typed or picked by hand is pinned; with the switch on, the colours that would otherwise fail follow it.
  const set = (m: "light" | "dark", name: string, v: string) => {
    const nextPinned = new Set(pinned).add(`${m}:${name}`);
    const next: Fields = { ...f, [m]: { ...f[m], [name]: v } };
    setPinned(nextPinned); setNote(null); setBefore(null); setMark(name);
    setF(sync && name.startsWith("--color-") ? merge(next, keepInStep(inputOf(next), nextPinned).fields) : next);
  };
  const followAgain = (m: "light" | "dark", name: string) => {
    const nextPinned = new Set(pinned); nextPinned.delete(`${m}:${name}`);
    setPinned(nextPinned);
    if (sync) setF((p) => merge(p, keepInStep(inputOf(p), nextPinned).fields));
  };
  const fix = () => {
    const fixed = fixLook(inputOf(f), pinned);
    if (!fixed) { setNote("No shade works for this colour. Choose another one."); return; }
    setBefore(f); setF(fixed); setNote(null);
  };
  const discard = () => { setF(fieldsOf(workspace)); setLogo({ url: theme?.slides.logo ?? null, ratio: theme?.slides.logo_ratio ?? null }); setPinned(new Set()); setNote(null); setBefore(null); setMark(null); };
  const save = () => start(async () => {
    try {
      if (lookDirty) unwrap(await saveWorkspaceAppLook(inputOf(f)));
      if (logoDirty && theme) unwrap(await saveTheme(theme.id, theme.name, theme.tokens, { ...theme.slides, logo: logo.url, logo_ratio: logo.ratio ?? theme.slides.logo_ratio }));
      toast.success("App saved");
      router.refresh();
    } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const reset = async () => {
    if (!(await confirm({ title: "Reset to Ziffr's colours?", description: "Everyone in the Workspace sees Ziffr's colours, fonts and corners again. The logo stays.", confirmLabel: "Reset" }))) return;
    start(async () => { try { unwrap(await saveWorkspaceAppLook(null)); setF(fieldsOf(null)); toast.success("Back to Ziffr's look"); router.refresh(); } catch (err) { toast.error("Not saved", { description: shown(err) }); } });
  };
  const load = async (picked: File | undefined) => {
    if (!picked) return;
    if (picked.size > MAX_FILE) { toast.error("Not read", { description: "That file is too large to be an App Look." }); return; }
    let parsed: unknown;
    try { parsed = JSON.parse(await picked.text()); } catch { toast.error("Not read", { description: "The file is not JSON." }); return; }
    const v = validateAppLook(parsed);
    if (!v.ok) { toast.error("This look is refused", { description: v.refusals.slice(0, 3).map((r) => r.reason.slice(0, 200)).join("; ") }); return; }
    setF(fieldsOf(v.look));
  };
  const download = () => {
    if (!checked.ok) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(checked.look, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "ziffr-app-look.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const addLogo = async (picked: File | undefined) => {
    if (!picked) return;
    try { setLogo(await readImage(picked, 256_000, true)); setMark("logo"); } catch (err) { toast.error("Image not added", { description: shown(err) }); }
  };

  const resolved = resolveAppLook(wear);
  const row = (v: LookVariable) => {
    const label = MENU_LABELS[v.name] ?? v.label;
    if (v.kind === "font") return <FontChooser key={v.name} label={label} none="Ziffr's font" disabled={!can} value={f.light[v.name] ?? ""} onChange={(x) => set("light", v.name, x)} />;
    if (v.kind === "radius") return <SizeRow key={v.name} label={v.name === "--radius" ? "Fields" : v.name === "--radius-card" ? "Cards" : "Buttons"} max={32} disabled={!can} value={parseFloat(f.light[v.name] ?? DEFAULT_APP_LOOK.light[v.name]) || 0} onChange={(n) => set("light", v.name, `${n}px`)} />;
    if (v.kind === "shadow") return (
      <label key={v.name} data-control={v.name} className="grid gap-1 text-sm">{label}
        <Input disabled={!can} value={f.light[v.name] ?? ""} placeholder={DEFAULT_APP_LOOK.light[v.name]} onChange={(e) => set("light", v.name, e.target.value)} spellCheck={false} maxLength={200} className="h-11 font-mono text-xs max-lg:text-base lg:h-8" />
      </label>
    );
    return (
      <ColourRow key={v.name} control={v.name} label={label} disabled={!can} active={mark === v.name}
        value={f[mode][v.name] ?? ""} placeholder={resolved[mode][v.name]} swatch={resolved[mode][v.name] ?? ""}
        onChange={(x) => set(mode, v.name, x)} pinned={pinned.has(`${mode}:${v.name}`)} onFollow={() => followAgain(mode, v.name)}
        note={causes.find((c) => c.name === v.name && c.mode === mode)?.sentence} />
    );
  };

  const jumpTo = (id: string) => revealIn(controls.current, `[data-group="${id}"]`);
  // A click on the picture: the nearest part says which variables draw it; the first is the one to change.
  const pick = (e: React.MouseEvent) => {
    const name = (e.target as Element).closest("[data-uses]")?.getAttribute("data-uses")?.split(" ")[0];
    if (!name) return;
    setMark(name);
    revealIn(controls.current, name === "logo" ? `[data-group="logo"]` : `[data-control="${name}"], [data-group="${LOOK_GROUPS.find((g) => g.variables.some((v) => v.name === name))?.id}"]`);
  };

  const logoGroup = (
    <ControlGroup key="logo" id="logo" label="Logo">
      <div className="flex items-center gap-2">
        <span className="flex h-11 w-24 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-border bg-sidebar p-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- the Workspace's own small logo */}
          {logo.url ? <img src={logo.url} alt="Current logo" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-sidebar-foreground">None</span>}
        </span>
        <Button type="button" variant="outline" disabled={!canLogo} onClick={() => picture.current?.click()} className="max-lg:min-h-11"><ImagePlus aria-hidden />{logo.url ? "Replace logo" : "Add logo"}</Button>
        {logo.url && <Button type="button" variant="ghost" disabled={!canLogo} onClick={() => { setLogo({ url: null, ratio: null }); setMark("logo"); }} className="size-11 p-0 lg:size-8"><Trash2 aria-hidden /><span className="sr-only">Remove logo</span></Button>}
        <input ref={picture} type="file" accept="image/png,image/jpeg,image/svg+xml" className="sr-only" tabIndex={-1} aria-label="Logo file" onChange={(e) => { void addLogo(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <p className="text-xs text-muted-foreground">{theme ? "Also shown on slides and mails." : "Make an App Content theme the team default under Content to add a logo."}</p>
    </ControlGroup>
  );

  const body = (
    <>
      {GROUP_ORDER.map((id) => {
        if (id === "logo") return logoGroup;
        const g = LOOK_GROUPS.find((x) => x.id === id)!;
        const shadow = id === "corners" ? LOOK_GROUPS.find((x) => x.id === "shadow")!.variables : [];
        return (
          <ControlGroup key={id} id={id} label={id === "sidebar" ? "Menu" : id === "corners" ? "Corners and shadow" : g.label}>
            {[...g.variables, ...shadow].map(row)}
          </ControlGroup>
        );
      })}
      {can && (
        <div className="px-3 py-3">
          <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-0"><Checkbox checked={sync} onCheckedChange={(on) => setSync(on === true)} />Keep matching colours in step</label>
          <p className="mt-1 text-xs text-muted-foreground">An empty field keeps Ziffr&apos;s colour.</p>
        </div>
      )}
    </>
  );

  const problem = !checked.ok ? (checked.reasons[0] ?? (causes.length ? `${causes.length === 1 ? "One colour is" : `${causes.length} colours are`} hard to read.` : null)) : null;

  return (
    <>
      {dialog}
      <EditorFrame
        controlsRef={controls}
        nav={<SectionRail box={controls} items={SECTIONS} onJump={jumpTo} />}
        toolbar={<>
          <p className="min-w-0 flex-1 text-sm text-muted-foreground max-sm:basis-full">{!mayEdit ? "Only Owners and Admins change these." : demo ? "The demo saves nothing." : "These colours replace the accent and fonts your App Content gives the app."}</p>
          <PreviewSwitch label="Show in" value={mode} onChange={setMode} options={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }]} />
          {can && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="outline" className="size-11 p-0 lg:size-8" />}><Ellipsis aria-hidden /><span className="sr-only">Files and starting points</span></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuItem onClick={() => { setF(fieldsOf(DEFAULT_APP_LOOK)); setPinned(new Set()); }} className="max-lg:min-h-11"><Sparkles aria-hidden />Start from Ziffr&apos;s look</DropdownMenuItem>
                <DropdownMenuItem onClick={() => file.current?.click()} className="max-lg:min-h-11"><Upload aria-hidden />Load a look file</DropdownMenuItem>
                <DropdownMenuItem disabled={!checked.ok} onClick={download} className="max-lg:min-h-11"><FileDown aria-hidden />Download the look</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="App Look file" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
        </>}
        controls={body}
        preview={<div onClick={pick}><AppScreenPreview look={wear} mode={mode} mark={mark} logo={logo.url} name={workspaceName} /></div>}
        bar={mayEdit ? <>
          <div role="status" className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm max-sm:basis-full">
            {problem ? <>
              <span className="min-w-0 text-destructive">{note ?? problem}</span>
              {causes.length > 0 && <Button type="button" variant="outline" size="sm" onClick={fix} className="max-lg:min-h-11"><Sparkles aria-hidden />Make readable</Button>}
            </> : before ? <><span className="text-muted-foreground">Made readable.</span><Button type="button" variant="ghost" size="sm" onClick={() => { setF(before); setBefore(null); }} className="max-lg:min-h-11">Undo</Button></>
              : <span className="text-muted-foreground">{dirty ? "Unsaved changes" : "All saved"}</span>}
          </div>
          <Button type="button" variant="ghost" disabled={!can || pending || !workspace} onClick={() => void reset()} className="max-lg:min-h-11">Reset to Ziffr&apos;s</Button>
          <Button type="button" variant="outline" disabled={!dirty || pending} onClick={discard} className="max-lg:min-h-11">Discard</Button>
          <Button type="button" disabled={!can || pending || !dirty || (lookDirty && !checked.ok)} onClick={save} className="max-lg:min-h-11">Save</Button>
        </> : undefined}
      />
    </>
  );
}
