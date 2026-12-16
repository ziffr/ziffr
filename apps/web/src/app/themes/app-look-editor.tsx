"use client";
// The App Look flavour of the Theme editor (GLOSSARY: App Look, Theme): the colours, fonts, corners and shadow of Ziffr's
// own screens, with a live preview, reset to Ziffr's look and a look file to download and upload. Everything typed is
// checked here with the same validator the server runs (so the preview and the refusals match) and again on the server on
// save; a look whose text fails contrast is refused with the reason, never adjusted. Reasons hold untrusted text and are
// shown as text only.
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { FileDown, RotateCcw, Upload } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { saveWorkspaceAppLook } from "@/app/settings-actions";
import { APP_LOOK_COLOURS, APP_LOOK_RADII, DEFAULT_APP_LOOK, validateAppLook, type AppLook } from "@ziffr/core/app-look";
import { FONTS } from "@ziffr/core/themes";
import { AppLookPreview } from "@/components/app-look-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { PageCard } from "@/components/page-templates";

const MAX_FILE = 24000;
type Fields = { light: Record<string, string>; dark: Record<string, string> };
const fieldsOf = (look: AppLook | null): Fields => ({ light: { ...(look?.light ?? {}) }, dark: { ...(look?.dark ?? {}) } });
/** The fields as an input for the validator: what is typed, with the empty ones left out. */
const inputOf = (f: Fields) => {
  const clean = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v.trim() !== ""));
  return { light: clean(f.light), dark: clean(f.dark) };
};

/** The App Look editor for the Workspace's look; `may` is whether the person may save (Owners and Admins). */
export function AppLookEditor({ saved, may }: { saved: AppLook | null; may: boolean }) {
  const [f, setF] = useState<Fields>(() => fieldsOf(saved));
  const [mode, setMode] = useState<"light" | "dark">("light");
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const checked = useMemo(() => validateAppLook(inputOf(f)), [f]);
  // The preview keeps the last look that passed while the one being typed does not.
  const lastGood = useRef<AppLook | null>(saved);
  if (checked.ok) lastGood.current = checked.look;
  const set = (m: "light" | "dark", name: string, v: string) => setF((p) => ({ ...p, [m]: { ...p[m], [name]: v } }));
  const dirty = JSON.stringify(inputOf(f)) !== JSON.stringify(inputOf(fieldsOf(saved)));

  const save = (input: unknown, done: string) => start(async () => {
    try { unwrap(await saveWorkspaceAppLook(input as never)); toast.success(done); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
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
  const row = (name: string, label: string) => (
    <div key={name} className="grid grid-cols-1 gap-1 sm:grid-cols-[10rem_1fr_1fr] sm:items-center sm:gap-3">
      <span className="text-sm">{label}</span>
      <Input aria-label={`${label}, light`} value={f.light[name] ?? ""} placeholder={DEFAULT_APP_LOOK.light[name]} onChange={(e) => set("light", name, e.target.value)} disabled={!may} autoCapitalize="off" spellCheck={false} className="h-11 font-mono md:h-9" maxLength={60} />
      <Input aria-label={`${label}, dark`} value={f.dark[name] ?? ""} placeholder={DEFAULT_APP_LOOK.dark[name] ?? "worked out"} onChange={(e) => set("dark", name, e.target.value)} disabled={!may} autoCapitalize="off" spellCheck={false} className="h-11 font-mono md:h-9" maxLength={60} />
    </div>
  );
  const fontRow = (name: "--font-sans" | "--font-heading", label: string) => (
    <div key={name} className="grid grid-cols-1 gap-1 sm:grid-cols-[10rem_1fr] sm:items-center sm:gap-3">
      <span className="text-sm">{label}</span>
      <NativeSelect aria-label={label} value={f.light[name] ?? ""} onChange={(e) => set("light", name, e.target.value)} disabled={!may} className="h-11 md:h-9">
        <option value="">Ziffr&apos;s font</option>
        {Object.entries(FONTS).map(([id, font]) => <option key={id} value={id}>{font.label}</option>)}
      </NativeSelect>
    </div>
  );
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <PageCard title="Preview" action={
        <div role="group" aria-label="Preview in" className="flex gap-1">
          {(["light", "dark"] as const).map((m) => <Button key={m} type="button" size="sm" variant={mode === m ? "default" : "outline"} aria-pressed={mode === m} onClick={() => setMode(m)} className="min-h-11 md:min-h-8">{m === "light" ? "Light" : "Dark"}</Button>)}
        </div>
      }>
        <AppLookPreview look={lastGood.current} mode={mode} />
        {!checked.ok && (
          <div role="alert" className="text-sm text-destructive">
            <p className="font-medium">This look is refused as it stands, so the picture shows the last good one:</p>
            <ul className="mt-1 list-disc pl-5">
              {checked.refusals.slice(0, 8).map((r, i) => <li key={i}>{r.reason.slice(0, 300)}</li>)}
              {checked.refusals.length > 8 && <li>and {checked.refusals.length - 8} more</li>}
            </ul>
          </div>
        )}
      </PageCard>
      <PageCard title="Colours" action={<span className="hidden text-xs text-muted-foreground sm:block">Light, then dark (empty: worked out)</span>}>
        <p className="text-sm text-muted-foreground">Leave a field empty to keep Ziffr&apos;s colour. Write a hex colour such as #RRGGBB, or an rgb or oklch value. A pair that is hard to read, such as pale text on a pale ground, is refused with the reason.</p>
        {APP_LOOK_COLOURS.map((n) => row(n, n.replace("--color-", "").replace(/-/g, " ")))}
      </PageCard>
      <PageCard title="Fonts, corners and shadow">
        {fontRow("--font-sans", "Text")}
        {fontRow("--font-heading", "Headings")}
        {APP_LOOK_RADII.map((n) => (
          <div key={n} className="grid grid-cols-1 gap-1 sm:grid-cols-[10rem_1fr] sm:items-center sm:gap-3">
            <span className="text-sm">{n === "--radius" ? "Corners" : n === "--radius-card" ? "Card corners" : "Control corners"}</span>
            <Input aria-label={n} value={f.light[n] ?? ""} placeholder={DEFAULT_APP_LOOK.light[n]} onChange={(e) => set("light", n, e.target.value)} disabled={!may} spellCheck={false} className="h-11 font-mono md:h-9" maxLength={12} />
          </div>
        ))}
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-[10rem_1fr] sm:items-center sm:gap-3">
          <span className="text-sm">Card shadow</span>
          <Input aria-label="Card shadow" value={f.light["--shadow-card"] ?? ""} placeholder={DEFAULT_APP_LOOK.light["--shadow-card"]} onChange={(e) => set("light", "--shadow-card", e.target.value)} disabled={!may} spellCheck={false} className="h-11 font-mono md:h-9" maxLength={200} />
        </div>
      </PageCard>
      <div className="flex flex-wrap gap-2">
        {may && <Button type="button" disabled={pending || !checked.ok || !dirty} onClick={() => save(inputOf(f), "App Look saved")} className="min-h-11">Save the look</Button>}
        {may && <Button type="button" variant="outline" disabled={pending} onClick={() => { setF(fieldsOf(null)); save(null, "Back to Ziffr&apos;s look"); }} className="min-h-11"><RotateCcw aria-hidden />Reset to Ziffr&apos;s look</Button>}
        <Button type="button" variant="outline" disabled={!checked.ok} onClick={download} className="min-h-11"><FileDown aria-hidden />Download the look</Button>
        {may && (
          <>
            <Button type="button" variant="outline" onClick={() => file.current?.click()} className="min-h-11"><Upload aria-hidden />Load a look file</Button>
            <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="App Look file" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
          </>
        )}
      </div>
      {!may && <p className="text-sm text-muted-foreground">Only Owners and Admins change the Workspace&apos;s look.</p>}
    </div>
  );
}
