"use client";
// The Workspace's saved App Looks on the App tab (GLOSSARY: App Look; spec 0121, ticket #3704): which one is applied, which
// one the editor below shows, and what can be done with each. SECURITY: a name is a person's text and is only ever drawn
// as text; the core checks who may change the list, again, on the server.
import { useState } from "react";
import { Ellipsis, FileDown, Pencil, Plus, Trash2, Type, Upload } from "lucide-react";
import type { SavedAppLook } from "@ziffr/core/app-look-choice";
import { DEFAULT_APP_LOOK, resolveAppLook } from "@ziffr/core/app-look";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const SWATCHES = ["--color-sidebar", "--color-primary", "--color-background"] as const;

/** Offers a look as a file of the person's own. */
export function downloadLook(look: object, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(look, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  const slug = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  a.href = url; a.download = slug ? `${slug}.json` : "ziffr-app-look.json"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The list of saved looks. `selected` is the one in the editor (null: a new one not saved yet); `can` is Owners and Admins
 * outside the demo. `onRename` answers whether the name was saved. */
export function SavedLooks({ looks, selected, can, busy, max, onSelect, onNew, onLoad, onApply, onRename, onDelete }: {
  looks: SavedAppLook[]; selected: string | null; can: boolean; busy: boolean; max: number;
  onSelect: (id: string) => void; onNew: () => void; onLoad: () => void; onApply: (l: SavedAppLook) => void;
  onRename: (l: SavedAppLook, name: string) => Promise<boolean>; onDelete: (l: SavedAppLook) => void;
}) {
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const full = looks.length >= max;
  return (
    <section aria-label="Saved looks" className="mb-3 rounded-[var(--radius-card)] border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <h2 className="flex-auto whitespace-nowrap text-sm font-medium">Saved looks <span className="font-normal text-muted-foreground">{looks.length} of {max}</span></h2>
        {can && <>
          <Button type="button" variant="outline" size="sm" disabled={full || busy} onClick={onNew} className="max-lg:min-h-11"><Plus aria-hidden />New look</Button>
          <Button type="button" variant="outline" size="sm" disabled={full || busy} onClick={onLoad} className="max-lg:min-h-11"><Upload aria-hidden />Load a look file</Button>
        </>}
      </div>
      {!looks.length ? <p className="px-3 py-3 text-sm text-muted-foreground">None saved yet. Everyone sees Ziffr&apos;s look.</p> : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto">
          {looks.map((l) => {
            const colours = resolveAppLook(l.look ?? DEFAULT_APP_LOOK).light;
            return (
              <li key={l.id} className={cn("flex min-w-0 flex-wrap items-center gap-2 px-3 py-1.5", l.id === selected && "bg-accent")}>
                {renaming?.id === l.id ? (
                  <form className="flex min-w-0 flex-1 flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await onRename(l, renaming.name)) setRenaming(null); }}>
                    <Input autoFocus aria-label="Name of the look" value={renaming.name} maxLength={60} onChange={(e) => setRenaming({ id: l.id, name: e.target.value })} className="h-11 min-w-0 flex-1 max-sm:basis-full max-lg:text-base lg:h-8" />
                    <Button type="submit" size="sm" disabled={busy || !renaming.name.trim()} className="max-lg:min-h-11">Save name</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setRenaming(null)} className="max-lg:min-h-11">Cancel</Button>
                  </form>
                ) : <>
                  <Button type="button" variant="ghost" aria-current={l.id === selected ? "true" : undefined} onClick={() => onSelect(l.id)} className="h-auto min-h-11 min-w-0 flex-1 justify-start gap-2 px-1 text-left font-normal max-sm:basis-full lg:min-h-9">
                    <span aria-hidden className="flex shrink-0 overflow-hidden rounded-[var(--radius-control)] border border-border">
                      {SWATCHES.map((n) => <span key={n} className="h-5 w-3" style={{ background: colours[n] }} />)}
                    </span>
                    <span className="min-w-0 truncate max-sm:whitespace-normal max-sm:break-words">{l.name}</span>
                    {l.applied && <Badge variant="secondary">Applied</Badge>}
                    {!l.look && <span className="shrink-0 text-xs text-destructive">Cannot be read</span>}
                  </Button>
                  <div className="ml-auto flex items-center gap-2">
                    {can && !l.applied && <Button type="button" variant="outline" size="sm" disabled={busy || !l.look} onClick={() => onApply(l)} className="max-lg:min-h-11">Apply<span className="sr-only"> {l.name}</span></Button>}
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button type="button" variant="ghost" className="size-11 p-0 lg:size-8" />}><Ellipsis aria-hidden /><span className="sr-only">More for {l.name}</span></DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-52">
                        <DropdownMenuItem onClick={() => onSelect(l.id)} className="max-lg:min-h-11"><Pencil aria-hidden />{can ? "Edit" : "Show"}</DropdownMenuItem>
                        {can && <DropdownMenuItem onClick={() => setRenaming({ id: l.id, name: l.name })} className="max-lg:min-h-11"><Type aria-hidden />Rename</DropdownMenuItem>}
                        <DropdownMenuItem disabled={!l.look} onClick={() => l.look && downloadLook(l.look, l.name)} className="max-lg:min-h-11"><FileDown aria-hidden />Download</DropdownMenuItem>
                        {can && <DropdownMenuItem disabled={l.applied || busy} onClick={() => onDelete(l)} className="max-lg:min-h-11"><Trash2 aria-hidden />{l.applied ? "Delete (applied)" : "Delete"}</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
