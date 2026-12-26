"use client";
// The Workspace's saved App Looks on the App tab (GLOSSARY: App Look; spec 0121, ticket #3704): which one is applied, which
// one the editor below shows, and what can be done with each. SECURITY: a name is a person's text and is only ever drawn
// as text; the core checks who may change the list, again, on the server.
import { FileDown, Pencil, Plus, Trash2, Upload } from "lucide-react";
import type { SavedAppLook } from "@ziffr/core/app-look-choice";
import { DEFAULT_APP_LOOK, resolveAppLook } from "@ziffr/core/app-look";
import { Button } from "@/components/ui/button";
import { LookList } from "@/components/look-list";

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
  const full = looks.length >= max;
  return (
    <LookList
      label="Saved looks" count={`${looks.length} of ${max}`} selected={selected} busy={busy} onSelect={onSelect}
      unsaved={{ name: "Not saved yet", swatches: SWATCHES.map((n) => resolveAppLook(DEFAULT_APP_LOOK).light[n]) }}
      actions={can && <>
        <Button type="button" variant="outline" size="sm" disabled={full || busy} onClick={onNew} className="max-lg:min-h-11"><Plus aria-hidden />New look</Button>
        <Button type="button" variant="outline" size="sm" disabled={full || busy} onClick={onLoad} className="max-lg:min-h-11"><Upload aria-hidden />Load a look file</Button>
      </>}
      groups={[{ empty: "None saved yet. Everyone sees Ziffr's look.", rows: looks.map((l) => {
        const colours = resolveAppLook(l.look ?? DEFAULT_APP_LOOK).light;
        return {
          key: l.id, name: l.name, origin: "Team’s", swatches: SWATCHES.map((n) => colours[n]),
          badge: l.applied ? "Applied" : null, problem: l.look ? null : "Cannot be read",
          actions: [
            ...(can && !l.applied ? [{ label: "Apply", disabled: busy || !l.look, onClick: () => onApply(l) }] : []),
            { label: "Download", icon: FileDown, disabled: !l.look, onClick: () => { if (l.look) downloadLook(l.look, l.name); } },
          ],
          onRename: can ? (name: string) => onRename(l, name) : undefined,
          menu: [
            { label: can ? "Edit" : "Show", icon: Pencil, onClick: () => onSelect(l.id) },
            ...(can ? [{ label: l.applied ? "Delete (applied)" : "Delete", icon: Trash2, disabled: l.applied || busy, onClick: () => onDelete(l) }] : []),
          ],
        };
      }) }]}
    />
  );
}
