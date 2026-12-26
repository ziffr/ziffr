"use client";
// The table both tabs of Appearance choose a design from (GLOSSARY: App Look, App Content): one row per design with a
// glimpse of its colours, its name, where it comes from and whether it is shown or the default. The section folds; folded
// it still names the design shown. It draws and hands on only; who may do what is decided by the caller and checked again
// by the core. SECURITY: a name is a person's text and is only ever drawn as text.
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Ellipsis, Type, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Something that can be done with a row: a button beside it, or an entry of its menu. */
type LookAction = { label: string; icon?: LucideIcon; onClick: () => void; disabled?: boolean };

/** One design. `swatches` are its colours side by side; `onRename` puts Rename second in the menu and answers whether the name was saved. */
export type LookRow = {
  key: string;
  name: string;
  origin: "Team’s" | "Standard";
  swatches: string[];
  /** Marks worth a badge, like "Applied" or "Team default". */
  badge?: string | null;
  problem?: string | null;
  /** Always visible as buttons. */
  actions: LookAction[];
  menu: LookAction[];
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

/**
 * The designs as a table under a heading that folds it, with the list's own buttons always in sight. `selected` is the key
 * of the one shown (null: none of them, then `unsaved` names what is shown). A group without rows says `empty`.
 */
export function LookList({ label, count, actions, groups, selected, unsaved, busy, onSelect }: {
  label: string; count: string; actions: React.ReactNode; groups: { heading?: string; rows: LookRow[]; empty?: string }[];
  selected: string | null; unsaved?: { name: string; swatches: string[] }; busy: boolean; onSelect: (key: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState<{ key: string; name: string } | null>(null);
  const shown = groups.flatMap((g) => g.rows).find((r) => r.key === selected);
  const current = shown ?? unsaved;
  // The table scrolls on its own: the row shown is brought into its view, without moving the page.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = box.current;
    const row = list?.querySelector<HTMLElement>("[data-shown]");
    if (!list || !row) return;
    const below = row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
    if (below > 0) list.scrollTop += below;
  }, [selected, open]);
  return (
    <Collapsible open={open} onOpenChange={setOpen} render={<section aria-label={label} />} className="mb-3 rounded-[var(--radius-card)] border border-border bg-card">
      <div className={cn("flex flex-wrap items-center gap-2 px-3 py-2", open && "border-b border-border")}>
        <h2 className="flex-auto text-sm font-medium">
          <CollapsibleTrigger render={<Button type="button" variant="ghost" size="sm" className="-ml-2 gap-1.5 px-2 max-lg:min-h-11" />}>
            <ChevronDown aria-hidden className={cn("transition-transform", !open && "-rotate-90")} />
            {label} <span className="font-normal text-muted-foreground">{count}</span>
          </CollapsibleTrigger>
        </h2>
        {actions}
        {!open && current && (
          <p className="flex min-w-0 basis-full items-center gap-2 text-sm">
            <Swatches colours={current.swatches} />
            <span className="min-w-0 break-words">{current.name}</span>
            {shown?.badge && <Badge variant="secondary">{shown.badge}</Badge>}
          </p>
        )}
      </div>
      <CollapsibleContent>
        <div ref={box} className="max-h-96 overflow-y-auto">
          <Table className="max-sm:block">
            <TableHeader className="max-sm:sr-only">
              <TableRow>
                <TableHead scope="col" className="px-3">Design</TableHead>
                <TableHead scope="col">From</TableHead>
                <TableHead scope="col">Status</TableHead>
                <TableHead scope="col"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            {groups.map((g, i) => (
              <TableBody key={g.heading ?? i} className="border-t border-border max-sm:block">
                {g.heading && (
                  <TableRow className="hover:bg-transparent max-sm:block">
                    <TableHead scope="colgroup" colSpan={4} className="h-8 px-3 text-xs max-sm:block max-sm:pt-2">{g.heading}</TableHead>
                  </TableRow>
                )}
                {!g.rows.length && (
                  <TableRow className="max-sm:block"><TableCell colSpan={4} className="whitespace-normal px-3 py-3 text-muted-foreground max-sm:block">{g.empty}</TableCell></TableRow>
                )}
                {g.rows.map((l) => {
                  const on = l.key === selected;
                  const rename: LookAction[] = l.onRename ? [{ label: "Rename", icon: Type, onClick: () => setRenaming({ key: l.key, name: l.name }) }] : [];
                  const menu = [...l.menu.slice(0, 1), ...rename, ...l.menu.slice(1)];
                  const cell = "whitespace-normal py-1.5 max-sm:block max-sm:p-0";
                  if (l.onRename && renaming?.key === l.key) return (
                    <TableRow key={l.key} data-shown={on ? "" : undefined} className="max-sm:block">
                      <TableCell colSpan={4} className="whitespace-normal px-3 py-1.5 max-sm:block">
                        <form className="flex min-w-0 flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await l.onRename!(renaming.name)) setRenaming(null); }}>
                          <Input autoFocus aria-label="Name of the look" value={renaming.name} maxLength={60} onChange={(e) => setRenaming({ key: l.key, name: e.target.value })} className="h-11 min-w-0 flex-1 max-sm:basis-full max-lg:text-base lg:h-8" />
                          <Button type="submit" size="sm" disabled={busy || !renaming.name.trim()} className="max-lg:min-h-11">Save name</Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => setRenaming(null)} className="max-lg:min-h-11">Cancel</Button>
                        </form>
                      </TableCell>
                    </TableRow>
                  );
                  return (
                    <TableRow key={l.key} data-shown={on ? "" : undefined} data-state={on ? "selected" : undefined} className="max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2 max-sm:px-3 max-sm:py-2">
                      <TableCell className={cn(cell, "w-full px-3 max-sm:basis-full")}>
                        <Button type="button" variant="ghost" aria-current={on ? "true" : undefined} onClick={() => onSelect(l.key)} className="h-auto min-h-11 w-full min-w-0 justify-start gap-2 whitespace-normal px-1 text-left font-normal lg:min-h-9">
                          <Swatches colours={l.swatches} />
                          <span className="min-w-0 break-words">{l.name}</span>
                        </Button>
                      </TableCell>
                      <TableCell className={cn(cell, "whitespace-nowrap text-muted-foreground")}>{l.origin}</TableCell>
                      <TableCell className={cell}>
                        <span className="flex flex-wrap items-center gap-1">
                          {on && <Badge variant="outline">Shown</Badge>}
                          {l.badge && <Badge variant="secondary">{l.badge}</Badge>}
                          {l.problem && <span className="text-xs text-destructive">{l.problem}</span>}
                        </span>
                      </TableCell>
                      <TableCell className={cn(cell, "pr-3 max-sm:basis-full")}>
                        <div className="flex items-center justify-end gap-2 max-sm:flex-wrap max-sm:pt-1">
                          {l.actions.map((a) => (
                            <Button key={a.label} type="button" variant="outline" size="sm" disabled={a.disabled} onClick={a.onClick} className="max-lg:min-h-11">
                              {a.icon && <a.icon aria-hidden />}{a.label}<span className="sr-only"> {l.name}</span>
                            </Button>
                          ))}
                          {menu.length > 0 && (
                            <DropdownMenu>
                              <DropdownMenuTrigger render={<Button type="button" variant="ghost" className="size-11 p-0 lg:size-8" />}><Ellipsis aria-hidden /><span className="sr-only">More for {l.name}</span></DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="min-w-52">
                                {menu.map((m) => <DropdownMenuItem key={m.label} disabled={m.disabled} onClick={m.onClick} className="max-lg:min-h-11">{m.icon && <m.icon aria-hidden />}{m.label}</DropdownMenuItem>)}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            ))}
          </Table>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
