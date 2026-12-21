"use client";
// The shared pieces of the in-page look editors on Appearance (GLOSSARY: App Look, App Content, Theme; spec 0121): one frame
// with controls on the left, the live preview on the right (on top on a phone) and a fixed bar for Save, Discard and
// Reset; the rows for colours, fonts and corners; and the warning before unsaved changes are left.
import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Pin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FONTS } from "@ziffr/core/themes";
import type { FontId } from "@ziffr/core/types";
import { cn } from "@/lib/utils";

/** The editor's frame: a toolbar, the controls beside the preview, and the bar at the bottom. On a desktop it fills the
 * window below the tabs, so the controls scroll in their column while the preview and the bar stay where they are. */
export function EditorFrame({ toolbar, nav, controls, preview, bar, controlsRef }: { toolbar: React.ReactNode; nav?: React.ReactNode; controls: React.ReactNode; preview: React.ReactNode; bar?: React.ReactNode; controlsRef?: React.Ref<HTMLDivElement> }) {
  // The window below the editor's own top: measured, as the header above it differs by trail, tabs and wrapping.
  const frame = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => el.style.setProperty("--editor-top", `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return (
    <div ref={frame} data-slot="look-editor" className="flex min-w-0 flex-col rounded-[var(--radius-card)] border border-border bg-card lg:h-[max(30rem,calc(100dvh-var(--editor-top,15rem)-1.5rem))]">
      <div className="flex min-h-14 flex-wrap items-center gap-2 border-b border-border px-3 py-1.5">{toolbar}</div>
      <div className={cn("flex min-h-0 flex-1 flex-col lg:grid", nav ? "lg:grid-cols-[8rem_20rem_minmax(0,1fr)]" : "lg:grid-cols-[22rem_minmax(0,1fr)]")}>
        {nav && <div className="relative min-w-0 border-border max-lg:border-b lg:overflow-y-auto lg:border-r">{nav}</div>}
        <div ref={controlsRef} className="relative min-w-0 lg:overflow-y-auto lg:overscroll-contain lg:border-r lg:border-border">{controls}</div>
        {/* On a phone the preview comes first and stays in view while the controls scroll under it. */}
        <div className="min-w-0 bg-muted max-lg:sticky max-lg:top-0 max-lg:z-10 max-lg:order-first max-lg:max-h-[38dvh] max-lg:overflow-y-auto max-lg:border-b max-lg:border-border lg:relative lg:overflow-y-auto">{preview}</div>
      </div>
      {bar && <div className="flex flex-wrap items-center gap-2 rounded-b-[var(--radius-card)] border-t border-border bg-card px-3 py-2 max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-md:bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom))]">{bar}</div>}
    </div>
  );
}

/** The editor's section navigation: a list with icons beside the controls (a scrolling row on a phone). The section in view
 * is marked; `box` is the controls column that scrolls. */
export function SectionRail({ items, onJump, box }: { items: { id: string; label: string; icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }> }[]; onJump: (id: string) => void; box: React.RefObject<HTMLElement | null> }) {
  const [active, setActive] = React.useState(items[0]?.id);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const spy = () => {
      const groups = [...el.querySelectorAll<HTMLElement>("[data-group]")].filter((g) => items.some((i) => i.id === g.dataset.group));
      const top = el.getBoundingClientRect().top + 48;
      const at = el.scrollTop + el.clientHeight >= el.scrollHeight - 2 ? groups.at(-1) : groups.filter((g) => g.getBoundingClientRect().top <= top).at(-1) ?? groups[0];
      if (at?.dataset.group) setActive(at.dataset.group);
    };
    el.addEventListener("scroll", spy, { passive: true });
    return () => el.removeEventListener("scroll", spy);
  }, [box, items]);
  return (
    <nav aria-label="Sections" className="flex gap-0.5 p-1.5 max-lg:overflow-x-auto lg:flex-col">
      {items.map((i) => (
        <Button key={i.id} type="button" variant="ghost" aria-current={active === i.id ? "true" : undefined}
          onClick={() => { onJump(i.id); setActive(i.id); }}
          className={cn("h-9 shrink-0 justify-start gap-2 px-2 text-sm font-normal text-muted-foreground max-lg:min-h-11", active === i.id && "bg-accent font-medium text-foreground")}>
          <i.icon aria-hidden className="size-4" />{i.label}
        </Button>
      ))}
    </nav>
  );
}

/** One group of controls: a short heading and rows under it, divided from the next by a line. */
export function ControlGroup({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <section data-group={id} aria-label={label} className="flex flex-col gap-2 border-b border-border px-3 py-3 last:border-b-0">
      <h3 className="text-sm font-semibold">{label}</h3>
      {children}
    </section>
  );
}

const HEX6 = /^#[0-9a-f]{6}$/i;

/** One colour: the swatch opens the picker, the field takes the value as text, and the pin says it was set by hand. `control`
 * is what a click on the preview jumps to; `note` is a readability warning under the row. */
export function ColourRow({ control, label, value, placeholder, swatch, onChange, pinned, onFollow, note, extra, disabled, active }: {
  control: string; label: string; value: string; placeholder?: string; swatch: string; onChange: (v: string) => void;
  pinned?: boolean; onFollow?: () => void; note?: string | null; extra?: React.ReactNode; disabled?: boolean; active?: boolean;
}) {
  return (
    <div data-control={control} className={cn("-mx-1.5 flex flex-col gap-1 rounded-[var(--radius-control)] px-1.5 py-0.5", active && "bg-accent")}>
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto_6.5rem] items-center gap-2 lg:grid-cols-[2rem_minmax(0,1fr)_auto_6.5rem]">
        <Input type="color" aria-label={label} disabled={disabled} value={(HEX6.test(value) ? value : swatch).toLowerCase()} onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="size-11 cursor-pointer appearance-none overflow-hidden rounded-[var(--radius-control)] border border-input bg-transparent p-0 dark:bg-transparent disabled:cursor-default lg:size-8 [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0" />
        <span className="min-w-0 truncate text-sm">{label}</span>
        <span className="flex items-center">
          {pinned && onFollow ? (
            <Button type="button" variant="ghost" onClick={onFollow} title="Set by you. Click to let it follow matching colours again." className="size-11 p-0 text-muted-foreground lg:size-8"><Pin aria-hidden className="size-3.5" /><span className="sr-only">Follow again ({label})</span></Button>
          ) : extra}
        </span>
        <Input aria-label={`${label} as text`} disabled={disabled} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoCapitalize="off" spellCheck={false} maxLength={60} className="h-11 px-2 font-mono text-xs max-lg:text-base lg:h-8" />
      </div>
      {note && <p role="status" className="text-xs text-destructive">{note}</p>}
    </div>
  );
}

/** A font chooser that shows every name in its own font. `none` is the label of the empty choice. */
export function FontChooser({ label, value, onChange, none, disabled }: { label: string; value: string; onChange: (v: string) => void; none?: string; disabled?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const font = value ? (FONTS as Partial<Record<FontId, (typeof FONTS)[keyof typeof FONTS]>>)[value as FontId] : undefined;
  return (
    <div data-control={label} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2">
      <span className="text-sm">{label}</span>
      {/* The stylesheets are asked for only once the list is opened, or for the font in use. */}
      {[...new Set(Object.values(FONTS).filter((f) => open || f === font).flatMap((f) => (f.href ? [f.href] : [])))].map((href) => <link key={href} href={href} rel="stylesheet" precedence="theme-font" />)}
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger render={<Button type="button" variant="outline" disabled={disabled} aria-label={label} className="h-11 min-w-0 justify-between gap-2 px-2.5 font-normal lg:h-9" />}>
          <span className="truncate" style={{ fontFamily: font?.stack }}>{font?.label ?? none}</span>
          <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-72 min-w-56">
          <DropdownMenuRadioGroup value={value} onValueChange={(v) => { onChange(String(v)); setOpen(false); }}>
            {none && <DropdownMenuRadioItem value="" className="max-lg:min-h-11">{none}</DropdownMenuRadioItem>}
            {Object.entries(FONTS).map(([id, f]) => <DropdownMenuRadioItem key={id} value={id} className="text-base max-lg:min-h-11" style={{ fontFamily: f.stack }}>{f.label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** A size in px as a slider with its value beside it. */
export function SizeRow({ label, value, max, onChange, disabled }: { label: string; value: number; max: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label data-control={label} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3rem] items-center gap-2 text-sm">
      <span>{label}</span>
      <Input type="range" aria-label={label} min={0} max={max} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="h-11 w-full border-0 bg-transparent px-0 accent-[var(--foreground)] lg:h-8 dark:bg-transparent" />
      <span className="fig text-right text-muted-foreground">{value} px</span>
    </label>
  );
}

/** A segmented choice for how the preview is shown. */
export function PreviewSwitch<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-[var(--radius-control)] bg-muted p-0.5">
      {options.map((o) => <Button key={o.id} type="button" size="sm" variant={value === o.id ? "outline" : "ghost"} aria-pressed={value === o.id} onClick={() => onChange(o.id)} className="px-2.5 text-xs max-lg:min-h-11">{o.label}</Button>)}
    </div>
  );
}

/** Brings a control or group into view inside the controls column and gives it the focus. */
export function revealIn(box: HTMLElement | null, selector: string) {
  const el = box?.querySelector<HTMLElement>(selector);
  if (!el) return;
  el.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  if (el.dataset.control !== undefined) el.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
}

/** Warns before unsaved changes are left: on closing or reloading the page, and on a link that leads elsewhere. */
export function useLeaveGuard(dirty: boolean, confirm: (o: { title: string; description: string; confirmLabel: string }) => Promise<boolean>) {
  const router = useRouter();
  const ask = React.useRef(confirm);
  ask.current = confirm;
  React.useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.closest("[data-preview]")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void ask.current({ title: "Leave without saving?", description: "Your changes on this page are lost.", confirmLabel: "Leave without saving" }).then((ok) => { if (ok) router.push(url.pathname + url.search + url.hash); });
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", before); document.removeEventListener("click", click, true); };
  }, [dirty, router]);
}
