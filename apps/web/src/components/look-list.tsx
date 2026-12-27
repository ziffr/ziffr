"use client";
// How both tabs of Appearance choose a design (GLOSSARY: App Look, App Content): the editor's top bar names the one shown,
// and "All looks" opens a Slide-over with one row per design: a glimpse of its colours, its name, whether it is the team
// default and a menu; where each person picks their own (App), a radio comes first. It draws and hands on only; who may do
// what is decided by the caller and checked again by the core. SECURITY: a name is a person's text and is only ever drawn
// as text.
import { useState } from "react";
import { Ellipsis, PanelRight, Type, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** An entry of a row's menu. */
type LookAction = { label: string; icon?: LucideIcon; onClick: () => void; disabled?: boolean };

/** One design. `swatches` are its colours side by side; `onRename` puts Rename into the menu and answers whether the name was saved. */
export type LookRow = {
  key: string;
  name: string;
  swatches: string[];
  /** The team's default: everyone wears it who has not chosen another. */
  teamDefault?: boolean;
  /** It cannot be picked as one's own (it cannot be read). */
  notMine?: boolean;
  problem?: string | null;
  menu: LookAction[];
  /** Where Rename goes in the menu: before this entry (at the end when it has none of that name). */
  renameBefore?: string;
  onRename?: (name: string) => Promise<boolean>;
};

/** A design's colours side by side. */
function Swatches({ colours }: { colours: string[] }) {
  return (
    <span aria-hidden className="flex shrink-0 overflow-hidden rounded-[var(--radius-control)] border border-border">
      {colours.map((c, n) => <span key={n} className="h-5 w-3" style={{ background: c }} />)}
    </span>
  );
}

/** The start of the editor's top bar: the design shown, and the button that opens the list of all of them. */
export function ShownLook({ name, swatches, teamDefault, onAll }: { name: string; swatches: string[]; teamDefault: boolean; onAll: () => void }) {
  return (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-2 max-sm:basis-full">
        <Swatches colours={swatches} />
        <p data-slot="shown-look" className="min-w-0 break-words text-sm font-medium">{name}</p>
        {teamDefault && <Badge className="shrink-0">Team default</Badge>}
      </div>
      <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" onClick={onAll} className="max-lg:min-h-11"><PanelRight aria-hidden />All looks</Button>
    </>
  );
}

// The shown row is brought into the panel's view when it is drawn.
const intoView = (row: HTMLElement | null) => row?.scrollIntoView?.({ block: "nearest" });

/**
 * The Slide-over of all designs. `selected` is the key of the one shown in the editor; choosing another keeps the panel
 * open. `mine` adds each person's own pick as radios: the key checked, and what picking another does. A group without rows
 * says `empty`. `children` are the dialogs of the page: while the panel is open they are nested in it, so that answering
 * one is not a tap beside the panel.
 */
export function LookList({ label, count, actions, groups, selected, mine, busy, onSelect, open, onOpenChange, footer, children }: {
  label: string; count: string; actions: React.ReactNode; groups: { heading: string; rows: LookRow[]; empty?: string }[];
  selected: string; mine?: { checked: string; disabled: boolean; onPick: (key: string) => void }; busy: boolean; onSelect: (key: string) => void;
  open: boolean; onOpenChange: (open: boolean) => void; footer?: string; children?: React.ReactNode;
}) {
  const [renaming, setRenaming] = useState<{ key: string; name: string } | null>(null);
  const change = (next: boolean) => { if (!next) setRenaming(null); onOpenChange(next); };
  return (
    <>
      {!open && children}
      <Sheet open={open} onOpenChange={change}>
        <SheetContent className="gap-0 overflow-hidden max-sm:max-w-none">
          <SheetHeader className="border-b-0 pb-2">
            <SheetTitle>{label} <span className="text-sm font-normal text-muted-foreground">{count}</span></SheetTitle>
          </SheetHeader>
          <div className={cn("flex flex-wrap gap-2 border-b border-border px-4", actions && "pb-3")}>{actions}</div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
            <Picking mine={mine}>
              {groups.map((g) => (
                <section key={g.heading} aria-label={g.heading}>
                  <h3 className="px-4 pt-3 pb-1 text-xs font-semibold text-muted-foreground">{g.heading}</h3>
                  {!g.rows.length && <p className="px-4 py-2 text-muted-foreground">{g.empty}</p>}
                  <ul>
                    {g.rows.map((l) => {
                      const on = l.key === selected;
                      if (l.onRename && renaming?.key === l.key) return (
                        <li key={l.key} className="px-4 py-1.5">
                          <form className="flex min-w-0 flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await l.onRename!(renaming.name)) setRenaming(null); }}>
                            <Input autoFocus aria-label="Name of the look" value={renaming.name} maxLength={60} onChange={(e) => setRenaming({ key: l.key, name: e.target.value })}
                              onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setRenaming(null); } }} className="h-11 min-w-0 basis-full max-lg:text-base lg:h-8" />
                            <Button type="submit" size="sm" disabled={busy || !renaming.name.trim()} className="max-lg:min-h-11">Save name</Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setRenaming(null)} className="max-lg:min-h-11">Cancel</Button>
                          </form>
                        </li>
                      );
                      const rename: LookAction[] = l.onRename ? [{ label: "Rename", icon: Type, onClick: () => setRenaming({ key: l.key, name: l.name }) }] : [];
                      const at = l.menu.findIndex((m) => m.label === l.renameBefore);
                      const menu = at < 0 ? [...l.menu, ...rename] : [...l.menu.slice(0, at), ...rename, ...l.menu.slice(at)];
                      return (
                        <li key={l.key} ref={on ? intoView : undefined} data-shown={on ? "" : undefined} className={cn("flex items-center gap-1 py-0.5 pr-2", mine ? "pl-1" : "pl-3", on && "bg-muted")}>
                          {mine && (
                            <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
                              <RadioGroupItem value={l.key} disabled={mine.disabled || l.notMine} aria-label={`Use ${l.name} for me`} />
                            </label>
                          )}
                          <Button type="button" variant="ghost" aria-current={on ? "true" : undefined} onClick={() => onSelect(l.key)} className="h-auto min-h-11 min-w-0 flex-1 justify-start gap-2 whitespace-normal px-1 text-left font-normal">
                            <Swatches colours={l.swatches} />
                            <span className="min-w-0 break-words">
                              {l.name}
                              {l.problem && <span className="block text-xs text-destructive">{l.problem}</span>}
                            </span>
                          </Button>
                          {l.teamDefault && <Badge className="shrink-0">Team default</Badge>}
                          <DropdownMenu>
                            <DropdownMenuTrigger render={<Button type="button" variant="ghost" className="size-11 shrink-0 p-0" />}><Ellipsis aria-hidden /><span className="sr-only">More for {l.name}</span></DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="min-w-52">
                              {menu.map((m) => <DropdownMenuItem key={m.label} disabled={m.disabled} onClick={m.onClick} className="max-lg:min-h-11">{m.icon && <m.icon aria-hidden />}{m.label}</DropdownMenuItem>)}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </Picking>
          </div>
          {footer && <p className="border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs text-muted-foreground">{footer}</p>}
          {open && children}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** The radios of one's own pick are one choice across both groups. */
function Picking({ mine, children }: { mine?: { checked: string; onPick: (key: string) => void }; children: React.ReactNode }) {
  return mine ? <RadioGroup value={mine.checked} onValueChange={(key) => mine.onPick(String(key))} aria-label="Your own look" className="block">{children}</RadioGroup> : <>{children}</>;
}
