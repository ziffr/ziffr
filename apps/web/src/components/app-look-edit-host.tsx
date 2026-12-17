"use client";
// The live App Look editor (GLOSSARY: App Look; spec 0121, ticket #3239): a panel at the side (at the bottom on a phone) over
// the real screen the person came from, which wears the draft as it is edited and goes back to the saved look when the panel
// closes. Opened by `?edit-look=1` on any screen, and only mounted for Owners and Admins (the layout decides; the core
// checks again on save). SECURITY: the draft reaches the page only as the custom properties `appLookVars` writes out for a
// look that passed `validateAppLook` (hex colours, known fonts, px lengths, canonical shadows); a draft that fails keeps
// the last good look on screen and its reasons are shown as text. Only the App Look variables on the body are touched: decks,
// slides and PowerPoint output never read the draft.
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Crosshair, FileDown, Pin, RotateCcw, Sparkles, Undo2, Upload } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { readWorkspaceAppLook, saveWorkspaceAppLook } from "@/app/settings-actions";
import { DEFAULT_APP_LOOK, resolveAppLook, validateAppLook, type AppLook } from "@ziffr/core/app-look";
import { FONTS } from "@ziffr/core/themes";
import { LOOK_GROUPS, applyToStyle, checkDraft, draftVars, fixLook, groupCauses, groupOf, keepInStep, labelOf, variableForElement, type LookVariable } from "@/lib/app-look-draft";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { LookGroupSection, LookPanel } from "@/components/look-editor-panel";
import { cn } from "@/lib/utils";

const PARAM = "edit-look";
const MAX_FILE = 24000;
type Fields = { light: Record<string, string>; dark: Record<string, string> };
const fieldsOf = (look: AppLook | null): Fields => ({ light: { ...(look?.light ?? {}) }, dark: { ...(look?.dark ?? {}) } });
/** What is typed, with the empty fields left out: the input for the validator and what Save sends. */
const inputOf = (f: Fields): Fields => {
  const clean = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v.trim() !== ""));
  return { light: clean(f.light), dark: clean(f.dark) };
};
const SCREENS = [["/metrics", "Metrics"], ["/dashboards", "Dashboards"], ["/settings/appearance", "Appearance"], ["/settings", "Settings"]] as const;

/** Mounts the editor while the address says `?edit-look=1`; nothing at all otherwise. */
export function AppLookEditHost({ allowed }: { allowed: boolean }) {
  const open = useSearchParams().get(PARAM) !== null;
  return allowed && open ? <Editor /> : null;
}

function Editor() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [saved, setSaved] = useState<AppLook | null | undefined>(undefined);
  const [f, setF] = useState<Fields>(fieldsOf(null));
  const [mode, setMode] = useState<"light" | "dark">(() => (typeof document !== "undefined" && document.documentElement.dataset.appearance === "dark" ? "dark" : "light"));
  const [contrast, setContrast] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pickNote, setPickNote] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(["brand"]));
  // Matching colours move together while this is on; a colour set by hand is "pinned" and never moves on its own.
  const [sync, setSync] = useState(true);
  const [pinned, setPinned] = useState<ReadonlySet<string>>(() => new Set());
  const [moved, setMoved] = useState<string[]>([]);
  const [fixNote, setFixNote] = useState<string | null>(null);
  // What "Fix it for me" moved (the colours that were typed) and the fields before it, for its Undo.
  const [fixUndo, setFixUndo] = useState<{ before: Fields; names: string[] } | null>(null);
  const [pending, start] = useTransition();
  const panel = useRef<HTMLElement>(null);
  const file = useRef<HTMLInputElement>(null);

  // The saved look, read once through the core when the editor opens (Owners and Admins only get one back).
  useEffect(() => {
    let live = true;
    readWorkspaceAppLook().then((r) => { if (live) { const look = unwrap(r); setSaved(look); setF(fieldsOf(look)); } }).catch(() => { if (live) setSaved(null); });
    return () => { live = false; };
  }, []);
  useEffect(() => { setContrast(document.documentElement.dataset.appearance === "contrast"); }, []);

  const checked = useMemo(() => checkDraft(inputOf(f)), [f]);
  // The page keeps the last look that passed while the one being typed does not.
  const lastGood = useRef<AppLook | null>(null);
  const lastGoodFields = useRef<Fields | null>(null);
  if (checked.ok) { lastGood.current = checked.look; lastGoodFields.current = fieldsOf(checked.look); }
  const wear = checked.ok ? checked.look : lastGood.current ?? saved ?? null;

  // The page wears the draft (never under High contrast, which ignores any look); closing puts the saved look back at once.
  const vars = useMemo(() => (wear && !contrast ? draftVars(wear) : null), [wear, contrast]);
  useEffect(() => {
    if (!vars) return;
    return applyToStyle(document.body.style, vars.vars);
  }, [vars]);
  // Light or dark for the draft: the page's own switch (the root's data-appearance and color-scheme), put back on close.
  useEffect(() => {
    if (contrast) return;
    const root = document.documentElement;
    const was = { appearance: root.dataset.appearance, scheme: root.style.colorScheme };
    root.dataset.appearance = mode;
    root.style.colorScheme = mode;
    return () => {
      if (was.appearance === undefined) delete root.dataset.appearance; else root.dataset.appearance = was.appearance;
      root.style.colorScheme = was.scheme;
    };
  }, [mode, contrast]);

  const close = useCallback(() => {
    const next = new URLSearchParams(params.toString());
    next.delete(PARAM);
    router.replace(next.size ? `${pathname}?${next}` : pathname);
  }, [params, pathname, router]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { if (picking) setPicking(false); else close(); } };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [picking, close]);

  // Pick mode: the next click on the page (outside the panel) says which colour that element uses instead of doing its thing.
  useEffect(() => {
    if (!picking) return;
    const click = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t || panel.current?.contains(t)) return;
      e.preventDefault(); e.stopPropagation();
      const hit = variableForElement(t);
      if (!hit) { setPickNote("I cannot tell which colour that is. Click another spot, or choose from the list."); return; }
      setPickNote(null);
      setPicking(false);
      const g = groupOf(hit.name);
      if (g) setOpenGroups((p) => new Set(p).add(g.id));
      setFocus(hit.name);
      setTimeout(() => panel.current?.querySelector(`[data-variable="${hit.name}"]`)?.scrollIntoView({ block: "center" }), 50);
    };
    document.addEventListener("click", click, true);
    const root = document.documentElement;
    const was = root.style.cursor;
    root.style.cursor = "crosshair";
    return () => { document.removeEventListener("click", click, true); root.style.cursor = was; };
  }, [picking]);

  const resetMarks = () => { setPinned(new Set()); setMoved([]); setFixNote(null); setFixUndo(null); };
  // A colour typed or picked by hand is pinned; with the switch on, the colours that would otherwise fail follow it.
  const set = (m: "light" | "dark", name: string, v: string) => {
    const nextPinned = new Set(pinned).add(`${m}:${name}`);
    const next: Fields = { ...f, [m]: { ...f[m], [name]: v } };
    setPinned(nextPinned); setFixNote(null); setFixUndo(null);
    if (sync) { const r = keepInStep(inputOf(next), nextPinned); setF(mergeMoved(next, r.fields)); setMoved(r.moved); } else { setF(next); setMoved([]); }
  };
  const mergeMoved = (typedFields: Fields, synced: Fields): Fields => ({ light: { ...typedFields.light, ...synced.light }, dark: { ...typedFields.dark, ...synced.dark } });
  const followAgain = (m: "light" | "dark", name: string) => {
    const nextPinned = new Set(pinned); nextPinned.delete(`${m}:${name}`);
    setPinned(nextPinned); setFixUndo(null);
    if (sync) { const r = keepInStep(inputOf(f), nextPinned); setF((p) => mergeMoved(p, r.fields)); setMoved(r.moved); }
  };
  const dirty = JSON.stringify(inputOf(f)) !== JSON.stringify(inputOf(fieldsOf(saved ?? null)));
  const save = (input: unknown, done: string, then?: () => void) => start(async () => {
    try { unwrap(await saveWorkspaceAppLook(input as never)); toast.success(done); then?.(); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const upload = async (picked: File | undefined) => {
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
  const resolved = resolveAppLook(wear ?? { light: {}, dark: {} });
  const notes = checked.notes;
  const causes = useMemo(() => (!checked.ok && checked.look && notes.length ? groupCauses(notes, checked.look, pinned) : []), [checked, notes, pinned]);
  const undoCauses = () => {
    const good = lastGoodFields.current ?? fieldsOf(saved ?? null);
    setF((p) => { const n = fieldsOf({ light: p.light, dark: p.dark }); for (const c of causes) { const v = good[c.mode][c.name]; if (v === undefined) delete n[c.mode][c.name]; else n[c.mode][c.name] = v; } return n; });
    setPinned((p) => { const n = new Set(p); for (const c of causes) n.delete(`${c.mode}:${c.name}`); return n; });
    setMoved([]); setFixNote(null);
  };
  const fixCauses = () => {
    const typed = inputOf(f);
    const fixed = fixLook(typed, pinned);
    if (!fixed) { setFixNote("I could not find a shade that works for this colour. Use Undo this change."); return; }
    // Only the colours the person typed count as moved: a colour worked out for them is not news.
    const names: string[] = [];
    for (const mode of ["light", "dark"] as const) for (const [n, v] of Object.entries(fixed[mode])) {
      const was = typed[mode][n];
      if (was !== undefined && was.toUpperCase() !== v.toUpperCase()) names.push(`${labelOf(n)} (${mode})`);
    }
    setFixUndo(names.length ? { before: f, names } : null);
    setF(fixed); setFixNote(null); setMoved([]);
  };
  const undoFix = () => { if (!fixUndo) return; setF(fixUndo.before); setFixUndo(null); setMoved([]); };

  const row = (v: LookVariable) => {
    const shownFor = (m: "light" | "dark") => f[m][v.name] ?? "";
    const fallback = (m: "light" | "dark") => resolved[m][v.name] ?? DEFAULT_APP_LOOK.light["--color-card"];
    const hexOf = (m: "light" | "dark") => (/^#[0-9a-f]{6}$/i.test(shownFor(m)) ? shownFor(m) : fallback(m));
    return (
      <div key={v.name} data-variable={v.name} className={cn("flex flex-col gap-1.5 rounded-[var(--radius-control)] border border-transparent p-1.5", focus === v.name && "border-ring bg-accent")}>
        <span className="text-sm font-medium">{v.label}</span>
        {v.kind === "colour" && (
          <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-2">
            {(["light", "dark"] as const).map((m) => (
              <div key={m} className="flex items-center gap-1.5">
                <input type="color" aria-label={`${v.label}, ${m}`} value={hexOf(m).toLowerCase()} onChange={(e) => set(m, v.name, e.target.value.toUpperCase())} className="h-11 w-11 shrink-0 cursor-pointer rounded-[var(--radius-control)] border border-input bg-card p-0.5" />
                <Input aria-label={`${v.label}, ${m} colour as text`} value={shownFor(m)} placeholder={m === "light" ? DEFAULT_APP_LOOK.light[v.name] : DEFAULT_APP_LOOK.dark[v.name] ?? "worked out"} onChange={(e) => set(m, v.name, e.target.value)} autoCapitalize="off" spellCheck={false} maxLength={60} className="h-11 font-mono md:h-9" />
              </div>
            ))}
          </div>
        )}
        {v.kind === "font" && (
          <NativeSelect aria-label={v.label} value={f.light[v.name] ?? ""} onChange={(e) => set("light", v.name, e.target.value)} className="h-11 md:h-9">
            <option value="">Ziffr&apos;s font</option>
            {Object.entries(FONTS).map(([id, font]) => <option key={id} value={id}>{font.label}</option>)}
          </NativeSelect>
        )}
        {(v.kind === "radius" || v.kind === "shadow") && (
          <Input aria-label={v.label} value={f.light[v.name] ?? ""} placeholder={DEFAULT_APP_LOOK.light[v.name]} onChange={(e) => set("light", v.name, e.target.value)} spellCheck={false} maxLength={v.kind === "radius" ? 12 : 200} className="h-11 font-mono md:h-9" />
        )}
        {v.kind === "colour" && (["light", "dark"] as const).filter((m) => pinned.has(`${m}:${v.name}`)).map((m) => (
          <p key={m} className="flex items-center gap-1.5 text-xs text-muted-foreground"><Pin aria-hidden className="size-3" />Set by you in {m}. Matching colours leave it alone.
            <Button type="button" variant="ghost" size="sm" onClick={() => followAgain(m, v.name)} className="min-h-11 px-2 text-xs">Follow again<span className="sr-only"> ({v.label}, {m})</span></Button></p>
        ))}
        {causes.filter((c) => c.name === v.name).map((c) => <p key={c.mode} role="status" className="text-xs text-foreground">{c.sentence}</p>)}
      </div>
    );
  };

  const links = SCREENS.map(([href, label]) => <Link key={href} href={`${href}?${PARAM}=1`} className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-border px-3 text-sm" aria-current={pathname === href ? "page" : undefined}>{label}</Link>);
  const fonts = vars?.fonts ?? [];
  return (
    <LookPanel ref={panel} label="Edit the Workspace's look" onClose={close} footer={<div className="flex w-full flex-col gap-1.5">
        {!checked.ok && <p className="px-1 text-xs text-muted-foreground">{causes.length ? "Fix the colour marked above to save." : "Fix the field named above to save."}</p>}
        <div className="flex items-center gap-2">
        <Button type="button" disabled={pending || !checked.ok || !dirty || saved === undefined} onClick={() => save(inputOf(f), "App Look saved", () => { router.refresh(); close(); })} className="min-h-11 flex-1">Save the look</Button>
        <Button type="button" variant="outline" onClick={close} className="min-h-11">Close</Button>
        </div>
      </div>}>
      {fonts.map((href) => <link key={href} href={href} rel="stylesheet" precedence="theme-font" data-theme-font={href} />)}
        {contrast && <p role="status" className="text-sm text-muted-foreground">High contrast is on in your Appearance, and it ignores any look, so the page does not show this draft. Switch to Light, Dark or System to see it.</p>}
        <div className="flex flex-wrap gap-2">
          <div role="group" aria-label="Show the page in" className="flex gap-1">
            {(["light", "dark"] as const).map((m) => <Button key={m} type="button" size="sm" variant={mode === m ? "default" : "outline"} aria-pressed={mode === m} onClick={() => setMode(m)} className="min-h-11">{m === "light" ? "Light" : "Dark"}</Button>)}
          </div>
          <Button type="button" size="sm" variant={picking ? "default" : "outline"} aria-pressed={picking} onClick={() => { setPicking((p) => !p); setPickNote(null); }} className="min-h-11"><Crosshair aria-hidden />Pick from the page</Button>
        </div>
        {picking && <p role="status" className="text-sm">Click anything on the page to jump to its colour. Nothing you click is opened. Escape stops.</p>}
        {pickNote && <p role="status" className="text-sm text-destructive">{pickNote}</p>}
        {!checked.ok && (
          <div role="status" className="sticky top-0 z-10 flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-muted p-3 text-sm">
            <p>The page keeps your last working look until this is fixed.</p>
            {checked.reasons.length > 0 && (
              <>
                <p className="font-medium">Some fields are not filled in correctly yet, so the look cannot be saved. The page keeps the last good one.</p>
                <ul className="list-disc pl-5">{checked.reasons.slice(0, 6).map((r, i) => <li key={`r${i}`}>{r}</li>)}</ul>
              </>
            )}
            {causes.length > 0 && (
              <>
                <p className="font-medium">This colour makes some text hard to read, so it cannot be saved yet.</p>
                <ul className="list-disc pl-5">{causes.map((c) => <li key={`${c.mode}${c.name}`}>{c.sentence}</li>)}</ul>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={undoCauses} className="min-h-11"><Undo2 aria-hidden />Undo this change</Button>
                  <Button type="button" onClick={fixCauses} className="min-h-11"><Sparkles aria-hidden />Fix it for me</Button>
                </div>
                {fixNote && <p>{fixNote}</p>}
                <details className="text-xs text-muted-foreground">
                  <summary className="min-h-11 cursor-pointer py-3">Details</summary>
                  <ul className="list-disc pl-5">{causes.flatMap((c) => c.details).map((d, i) => <li key={i}>{d}</li>)}</ul>
                </details>
              </>
            )}
          </div>
        )}
        {fixUndo && (
          <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
            <p>Fix it for me moved {fixUndo.names.length} {fixUndo.names.length === 1 ? "colour" : "colours"}: {fixUndo.names.join(", ")}.</p>
            <Button type="button" variant="outline" onClick={undoFix} className="min-h-11"><Undo2 aria-hidden />Undo this change</Button>
          </div>
        )}
        <label className="flex min-h-11 items-center gap-2 text-sm"><Checkbox checked={sync} onCheckedChange={(on) => { setSync(on === true); setMoved([]); }} className="size-5" />Keep matching colours in step</label>
        {sync && moved.length > 0 && <p role="status" className="text-xs text-muted-foreground">Moved with it: {moved.slice(0, 6).join(", ")}{moved.length > 6 ? ` and ${moved.length - 6} more` : ""}.</p>}
        <p className="text-xs text-muted-foreground">Leave a field empty to keep Ziffr&apos;s colour; an empty dark colour is worked out from the light one. Write colours as #RRGGBB, rgb or oklch.</p>
        {LOOK_GROUPS.map((g) => {
          const isOpen = openGroups.has(g.id);
          const failing = g.variables.some((v) => causes.some((c) => c.name === v.name));
          return (
            <LookGroupSection key={g.id} label={g.label} hint={g.hint} open={isOpen} flag={failing ? "has a colour to fix" : null} onToggle={() => setOpenGroups((p) => { const n = new Set(p); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })}>
              {g.variables.map(row)}
            </LookGroupSection>
          );
        })}
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">See it on another screen:</p>
          <div className="flex flex-wrap gap-2">{links}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => { setF({ light: { ...DEFAULT_APP_LOOK.light }, dark: { ...DEFAULT_APP_LOOK.dark } }); resetMarks(); }} className="min-h-11"><Sparkles aria-hidden />Start from Ziffr&apos;s look</Button>
          <Button type="button" variant="outline" disabled={!dirty} onClick={() => { setF(fieldsOf(saved ?? null)); resetMarks(); }} className="min-h-11"><Undo2 aria-hidden />Undo my changes</Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => { setF(fieldsOf(null)); resetMarks(); save(null, "Back to Ziffr's look", () => router.refresh()); }} className="min-h-11"><RotateCcw aria-hidden />Reset to Ziffr&apos;s look</Button>
          <Button type="button" variant="outline" disabled={!checked.ok} onClick={download} className="min-h-11"><FileDown aria-hidden />Download the look</Button>
          <Button type="button" variant="outline" onClick={() => file.current?.click()} className="min-h-11"><Upload aria-hidden />Load a look file</Button>
          <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="App Look file" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
    </LookPanel>
  );
}
