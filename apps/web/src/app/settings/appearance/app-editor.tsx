"use client";
// The App tab of Appearance (GLOSSARY: App Look; spec 0121): the panel of all looks with each person's own pick, and the
// Workspace's colours, menu, fonts, corners and logo of Ziffr's own screens, edited in the page beside a live picture. SECURITY: the draft reaches only the preview, as the custom
// properties `appLookVars` writes out for a look that passed `validateAppLook` (hex colours, known fonts, px lengths,
// canonical shadows); a draft that fails keeps the last good one and its reasons are shown as text. The core checks who may
// save, again, on the server. The logo is the team default App Content's, so it is saved through `saveThemeLogo`.
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AppWindow, Baseline, ChartColumn, CircleCheck, Copy, FileDown, Image as ImageIcon, ImagePlus, MousePointerClick, PanelLeft, Rows3, Sparkles, SquareRoundCorner, Trash2, Type } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { addWorkspaceAppLook, applyWorkspaceAppLook, deleteWorkspaceAppLook, renameWorkspaceAppLook, saveWorkspaceAppLook, setAppLookChoice } from "@/app/settings-actions";
import { saveThemeLogo } from "@/app/theme-actions";
import { DEFAULT_APP_LOOK, resolveAppLook, validateAppLook, type AppLook } from "@ziffr/core/app-look";
import type { AppLookChoice, SavedAppLook } from "@ziffr/core/app-look-choice";
import type { Theme } from "@ziffr/core/types";
import { LOOK_GROUPS, checkDraft, fixLook, groupCauses, keepInStep, type LookVariable } from "@/lib/app-look-draft";
import { readImage } from "@/app/themes/slides-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/confirm-dialog";
import { ColourRow, ControlGroup, EditorFrame, FontChooser, PreviewSwitch, SectionRail, SizeRow, revealIn, useLeaveGuard } from "@/components/look-editor-kit";
import { AppScreenPreview } from "./app-preview";
import { LoadLookDialog } from "@/components/load-look-dialog";
import { ShownLook } from "@/components/look-list";
import { SavedLooks, ZIFFR, downloadLook, swatchesOf } from "./saved-looks";

const MAX_FILE = 24000;
const MAX_LOOKS = 20;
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

/** A look file's name as the name of the saved look. */
const nameOfFile = (file: string | null) => (file ?? "").replace(/(\.app-look)?\.json$/i, "").replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 60).trim() || "Loaded look";

/** A look file's text, read and checked. */
function readLook(text: string) {
  if (text.length > MAX_FILE) return { problems: [{ message: "That is too large to be an App Look." }] };
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { problems: [{ message: "This is not JSON." }] }; }
  const v = validateAppLook(parsed);
  return v.ok ? { look: v.look, problems: [] } : { problems: v.refusals.map((r) => ({ message: r.reason.slice(0, 200) })) };
}
const checkLookFile = (text: string, file: string | null) => { const r = readLook(text); return { name: nameOfFile(file), problems: r.problems }; };

/** The editor for Ziffr's own screens, with the panel of all looks. `mayEdit` is Owners and Admins; others see it read-only and
 * pick their own (`choice`). `theme` is the team default App Content, which holds the logo (null: the Workspace has none). */
export function AppEditor({ looks, choice, mayEdit, demo, theme, mayEditTheme, workspaceName }: { looks: SavedAppLook[]; choice: AppLookChoice; mayEdit: boolean; demo: boolean; theme: Theme | null; mayEditTheme: boolean; workspaceName: string }) {
  const router = useRouter();
  // The row shown in the editor: a saved look's id, or Ziffr's own, which is read-only.
  const [selected, setSelected] = useState<string>(() => looks.find((l) => l.applied)?.id ?? ZIFFR);
  const current = looks.find((l) => l.id === selected) ?? null;
  const stored = current?.look ?? null;
  const applied = looks.find((l) => l.applied) ?? null;
  const shownName = current?.name ?? "Ziffr's look";
  const [name, setName] = useState(shownName);
  // The person's own pick, shown at once and put back if the server refuses it.
  const [mine, setMine] = useState(choice);
  const [givenChoice, setGivenChoice] = useState(choice);
  if (givenChoice !== choice) { setGivenChoice(choice); setMine(choice); }
  const [loading, setLoading] = useState(false);
  const [allLooks, setAllLooks] = useState(false);
  const [f, setF] = useState<Fields>(() => fieldsOf(stored));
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
  const picture = useRef<HTMLInputElement>(null);
  const can = mayEdit && !demo;
  // Ziffr's own look is never changed; a copy of it is.
  const edit = can && current !== null;
  // The logo belongs to the team default App Content, not to a look: it can be changed whichever row is shown.
  const canLogo = can && mayEditTheme && theme !== null;

  const checked = useMemo(() => checkDraft(inputOf(f)), [f]);
  // The preview keeps the last look that passed while the one being typed does not.
  const lastGood = useRef<AppLook>(stored ?? { light: {}, dark: {} });
  if (checked.ok) lastGood.current = checked.look;
  // A look that only fails contrast is shown as typed, so the person sees what is hard to read.
  const wear = checked.ok ? checked.look : checked.look ?? lastGood.current;
  const causes = useMemo(() => (!checked.ok && checked.look && checked.notes.length ? groupCauses(checked.notes, checked.look, pinned) : []), [checked, pinned]);

  const lookDirty = JSON.stringify(inputOf(f)) !== JSON.stringify(inputOf(fieldsOf(stored)));
  const logoDirty = logo.url !== (theme?.slides.logo ?? null);
  const nameDirty = current !== null && name !== current.name;
  const dirty = lookDirty || logoDirty || nameDirty;
  useLeaveGuard(dirty, confirm);
  // A save brings a newer look or logo: the draft starts again from it.
  const stamp = JSON.stringify([selected, stored, current?.name, theme?.updated_at]);
  const [seen, setSeen] = useState(stamp);
  if (seen !== stamp) { setSeen(stamp); setName(shownName); setF(fieldsOf(stored)); setLogo({ url: theme?.slides.logo ?? null, ratio: theme?.slides.logo_ratio ?? null }); setPinned(new Set()); setNote(null); setBefore(null); }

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
  const discard = () => { setName(shownName); setF(fieldsOf(stored)); setLogo({ url: theme?.slides.logo ?? null, ratio: theme?.slides.logo_ratio ?? null }); setPinned(new Set()); setNote(null); setBefore(null); setMark(null); };
  // Runs one change of the list; `true` when it was made.
  const change = (work: () => Promise<void>, done: string) => new Promise<boolean>((resolve) => start(async () => {
    try { await work(); toast.success(done); router.refresh(); resolve(true); }
    catch (err) { toast.error("Not saved", { description: shown(err) }); resolve(false); }
  }));
  const save = () => {
    void change(async () => {
      if (current && nameDirty) unwrap(await renameWorkspaceAppLook(current.id, name));
      if (current && lookDirty) unwrap(await saveWorkspaceAppLook(current.id, inputOf(f)));
      if (logoDirty && theme) unwrap(await saveThemeLogo(theme.id, logo.url, logo.ratio));
    }, current && lookDirty && !current.applied ? "Saved. Make it the team default so everyone sees it." : "App saved");
  };
  // Leaving a look with unsaved changes (the logo's draft is dropped too) asks first.
  const leave = async () => !dirty || (await confirm({ title: "Leave without saving?", description: "What you changed and did not save is lost.", confirmLabel: "Leave" }));
  const select = async (id: string) => {
    if (id === selected || !(await leave())) return;
    setSelected(id);
  };
  // One more saved look, opened in the editor. Nobody wears it until it is picked.
  const add = async (lookName: string, look: Parameters<typeof addWorkspaceAppLook>[1], done: string) => {
    if (!(await leave())) return;
    void change(async () => { setSelected(unwrap(await addWorkspaceAppLook(lookName, look)).id); }, done);
  };
  const duplicate = (l: SavedAppLook | null) => add(`${l?.name ?? "Ziffr's look"} copy`.slice(0, 60), l?.look ?? DEFAULT_APP_LOOK, "Copy saved");
  const makeDefault = async (l: SavedAppLook | null) => {
    if (!(await confirm({ title: "Make this the team default?", description: l ? `Everyone in the Workspace who wears its look sees "${l.name}".` : "Everyone in the Workspace who wears its look sees Ziffr's colours, fonts and corners again. Your saved looks and the logo stay.", confirmLabel: "Make team default" }))) return;
    void change(async () => { unwrap(await applyWorkspaceAppLook(l?.id ?? null)); }, "Team default changed");
  };
  const pickMine = (next: AppLookChoice) => {
    const last = mine;
    setMine(next);
    start(async () => {
      try { unwrap(await setAppLookChoice(next)); if (demo) toast("In the demo this is not saved"); }
      catch (err) { setMine(last); toast.error("Not saved", { description: shown(err) }); }
    });
  };
  // Only the draft changes; nothing is saved until Save.
  const reset = async () => {
    if (!(await confirm({ title: "Reset to Ziffr's?", description: "The colours, fonts and corners here become Ziffr's. Nothing changes until you save.", confirmLabel: "Reset" }))) return;
    setF(fieldsOf(DEFAULT_APP_LOOK)); setPinned(new Set()); setNote(null); setBefore(null);
  };
  const rename = (l: SavedAppLook, next: string) => change(async () => { unwrap(await renameWorkspaceAppLook(l.id, next)); }, "Renamed");
  const remove = async (l: SavedAppLook) => {
    if (!(await confirm({ title: "Delete this look?", description: `"${l.name}" is deleted. People who chose it see the team default again.`, confirmLabel: "Delete" }))) return;
    void change(async () => { unwrap(await deleteWorkspaceAppLook(l.id)); if (l.id === selected) setSelected(applied?.id ?? ZIFFR); }, "Look deleted");
  };
  const download = () => { if (!current) downloadLook(DEFAULT_APP_LOOK, shownName); else if (checked.ok) downloadLook(checked.look, current.name); };
  const addLogo = async (picked: File | undefined) => {
    if (!picked) return;
    try { setLogo(await readImage(picked, 256_000, true)); setMark("logo"); } catch (err) { toast.error("Image not added", { description: shown(err) }); }
  };

  const resolved = resolveAppLook(wear);
  const row = (v: LookVariable) => {
    const label = MENU_LABELS[v.name] ?? v.label;
    if (v.kind === "font") return <FontChooser key={v.name} label={label} none="Ziffr's font" disabled={!edit} value={f.light[v.name] ?? ""} onChange={(x) => set("light", v.name, x)} />;
    if (v.kind === "radius") return <SizeRow key={v.name} label={v.name === "--radius" ? "Fields" : v.name === "--radius-card" ? "Cards" : "Buttons"} max={32} disabled={!edit} value={parseFloat(f.light[v.name] ?? DEFAULT_APP_LOOK.light[v.name]) || 0} onChange={(n) => set("light", v.name, `${n}px`)} />;
    if (v.kind === "shadow") return (
      <label key={v.name} data-control={v.name} className="grid gap-1 text-sm">{label}
        <Input disabled={!edit} value={f.light[v.name] ?? ""} placeholder={DEFAULT_APP_LOOK.light[v.name]} onChange={(e) => set("light", v.name, e.target.value)} spellCheck={false} maxLength={200} className="h-11 font-mono text-xs max-lg:text-base lg:h-8" />
      </label>
    );
    return (
      <ColourRow key={v.name} control={v.name} label={label} disabled={!edit} active={mark === v.name}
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
      <div className="grid gap-2 px-3 py-3">
        <label className="grid gap-1 text-sm">Name
          <Input value={name} disabled={!edit} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-11 max-lg:text-base lg:h-8" />
        </label>
        <p className="text-xs text-muted-foreground">{!mayEdit ? "Only Owners and Admins change these." : demo ? "The demo saves nothing." : !current ? "Ziffr's look cannot be changed. Duplicate it to edit a copy." : "These colours replace the accent and fonts your App Content gives the app."}</p>
      </div>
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
      {edit && (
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
      <SavedLooks looks={looks} selected={selected} choice={mine} mayEdit={mayEdit} can={can} busy={pending} max={MAX_LOOKS} open={allLooks} onOpenChange={setAllLooks}
        onSelect={(key) => void select(key)} onPick={pickMine} onNew={() => void add("New look", DEFAULT_APP_LOOK, "New look saved")}
        onLoad={() => void leave().then((ok) => { if (ok) { discard(); setLoading(true); } })}
        onDefault={(l) => void makeDefault(l)} onRename={rename} onDuplicate={(l) => void duplicate(l)} onDelete={(l) => void remove(l)}>
        {dialog}
        {loading && (
          <LoadLookDialog
            hint="Paste the file or upload it. It holds colours, fonts and corners only, never a logo." placeholder='{ "light": { … }, "dark": { … } }' maxBytes={MAX_FILE}
            check={checkLookFile}
            onSave={async (text, file) => {
              const { look } = readLook(text);
              if (!look) return [];
              const ok = await change(async () => { setSelected(unwrap(await addWorkspaceAppLook(nameOfFile(file), look)).id); }, "Added to this Workspace");
              if (ok) setLoading(false);
              return [];
            }}
            onClose={() => setLoading(false)}
          />
        )}
      </SavedLooks>
      <EditorFrame
        controlsRef={controls}
        nav={<SectionRail box={controls} items={SECTIONS} onJump={jumpTo} />}
        toolbar={<>
          <ShownLook name={shownName} swatches={swatchesOf(stored)} teamDefault={current ? current.applied : !applied} onAll={() => setAllLooks(true)} />
          <PreviewSwitch label="Show in" value={mode} onChange={setMode} options={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }]} />
          {can && <Button type="button" variant="outline" size="sm" disabled={pending || looks.length >= MAX_LOOKS || (current !== null && !current.look)} onClick={() => void duplicate(current)} className="max-lg:min-h-11"><Copy aria-hidden />Duplicate</Button>}
          <Button type="button" variant="outline" size="sm" disabled={current !== null && !checked.ok} onClick={download} className="max-lg:min-h-11"><FileDown aria-hidden />Download the look</Button>
        </>}
        controls={body}
        preview={<div onClick={pick}><AppScreenPreview look={wear} mode={mode} mark={mark} logo={logo.url} name={workspaceName} /></div>}
        bar={!mayEdit ? undefined : !current ? <>
          <p role="status" className="min-w-0 flex-1 text-sm text-muted-foreground max-sm:basis-full">{logoDirty ? "Unsaved logo" : "Ziffr's look is read-only."}</p>
          <Button type="button" disabled={!can || pending || looks.length >= MAX_LOOKS} onClick={() => void duplicate(null)} className="max-lg:min-h-11"><Copy aria-hidden />Duplicate to edit</Button>
          {canLogo && <>
            <Button type="button" variant="outline" disabled={!dirty || pending} onClick={discard} className="max-lg:min-h-11">Discard</Button>
            <Button type="button" disabled={pending || !logoDirty} onClick={save} className="max-lg:min-h-11">Save</Button>
          </>}
        </> : <>
          <div role="status" className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm max-sm:basis-full">
            {problem ? <>
              <span className="min-w-0 text-destructive">{note ?? problem}</span>
              {causes.length > 0 && <Button type="button" variant="outline" size="sm" disabled={!edit} onClick={fix} className="max-lg:min-h-11"><Sparkles aria-hidden />Make readable</Button>}
            </> : before ? <><span className="text-muted-foreground">Made readable.</span><Button type="button" variant="ghost" size="sm" onClick={() => { setF(before); setBefore(null); }} className="max-lg:min-h-11">Undo</Button></>
              : <span className="text-muted-foreground">{dirty ? "Unsaved changes" : "All saved"}</span>}
          </div>
          <Button type="button" variant="ghost" disabled={!edit || pending} onClick={() => void reset()} className="max-lg:min-h-11">Reset to Ziffr&apos;s</Button>
          <Button type="button" variant="outline" disabled={!dirty || pending} onClick={discard} className="max-lg:min-h-11">Discard</Button>
          <Button type="button" disabled={!edit || pending || !dirty || !name.trim() || (lookDirty && !checked.ok)} onClick={save} className="max-lg:min-h-11">Save</Button>
        </>}
      />
    </>
  );
}
