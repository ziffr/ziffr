"use client";
// The panel of App Looks on the App tab (GLOSSARY: App Look; spec 0121, ticket #3704): the Workspace's saved ones and Ziffr's own,
// which one is the team default, each person's own pick ("Mine") and what can be done with each. SECURITY: a name is a
// person's text and is only ever drawn as text; the core checks who may change the list, again, on the server.
import { Check, Copy, FileDown, Plus, Trash2, Upload } from "lucide-react";
import type { AppLookChoice, SavedAppLook } from "@ziffr/core/app-look-choice";
import { DEFAULT_APP_LOOK, resolveAppLook } from "@ziffr/core/app-look";
import { Button } from "@/components/ui/button";
import { LookList, type LookRow } from "@/components/look-list";

const SWATCHES = ["--color-sidebar", "--color-primary", "--color-background"] as const;
/** The colours a row and the editor's top bar show of a look (null: Ziffr's own). */
export const swatchesOf = (look: SavedAppLook["look"]) => { const c = resolveAppLook(look ?? DEFAULT_APP_LOOK).light; return SWATCHES.map((n) => c[n]); };
/** The key of Ziffr's own row; a saved look's key is its id. */
export const ZIFFR = "ziffr";

/** Offers a look as a file of the person's own. */
export function downloadLook(look: object, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(look, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  const slug = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  a.href = url; a.download = slug ? `${slug}.json` : "ziffr-app-look.json"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The panel of all looks. `selected` is the one in the editor, `choice` the person's own; `mayEdit` is Owners and Admins, `can`
 * the same outside the demo. `onRename` answers whether the name was saved. */
export function SavedLooks({ looks, selected, choice, mayEdit, can, busy, max, onSelect, onPick, onNew, onLoad, onDefault, onRename, onDuplicate, onDelete, open, onOpenChange, children }: {
  looks: SavedAppLook[]; selected: string; choice: AppLookChoice; mayEdit: boolean; can: boolean; busy: boolean; max: number;
  onSelect: (key: string) => void; onPick: (choice: AppLookChoice) => void; onNew: () => void; onLoad: () => void;
  onDefault: (l: SavedAppLook | null) => void; onRename: (l: SavedAppLook, name: string) => Promise<boolean>;
  onDuplicate: (l: SavedAppLook | null) => void; onDelete: (l: SavedAppLook) => void;
  open: boolean; onOpenChange: (open: boolean) => void; children?: React.ReactNode;
}) {
  const full = looks.length >= max;
  const applied = looks.find((l) => l.applied) ?? null;
  // The team default's row. "workspace" follows it, also when it changes later.
  const teamKey = applied?.id ?? ZIFFR;
  const ziffr: LookRow = {
    key: ZIFFR, name: "Ziffr's look", swatches: swatchesOf(null), teamDefault: !applied,
    menu: [
      ...(can && applied ? [{ label: "Make team default", icon: Check, disabled: busy, onClick: () => onDefault(null) }] : []),
      { label: "Download", icon: FileDown, onClick: () => downloadLook(DEFAULT_APP_LOOK, "Ziffr's look") },
      ...(can ? [{ label: "Duplicate", icon: Copy, disabled: full || busy, onClick: () => onDuplicate(null) }] : []),
    ],
  };
  const rows: LookRow[] = looks.map((l) => ({
    key: l.id, name: l.name, swatches: swatchesOf(l.look), teamDefault: l.applied,
    problem: l.look ? null : "Cannot be read", notMine: !l.look,
    onRename: can ? (name: string) => onRename(l, name) : undefined, renameBefore: "Duplicate",
    menu: [
      ...(can && !l.applied ? [{ label: "Make team default", icon: Check, disabled: busy || !l.look, onClick: () => onDefault(l) }] : []),
      { label: "Download", icon: FileDown, disabled: !l.look, onClick: () => { if (l.look) downloadLook(l.look, l.name); } },
      ...(can ? [
        { label: "Duplicate", icon: Copy, disabled: full || busy || !l.look, onClick: () => onDuplicate(l) },
        { label: l.applied ? "Delete (team default)" : "Delete", icon: Trash2, disabled: l.applied || busy, onClick: () => onDelete(l) },
      ] : []),
    ],
  }));
  return (
    <LookList
      label="App Looks" count={`${looks.length} of ${max}`} selected={selected} busy={busy} onSelect={onSelect} open={open} onOpenChange={onOpenChange}
      footer="The dot marks your own look. It changes your screens only."
      mine={{ checked: choice === "workspace" ? teamKey : choice, disabled: busy, onPick: (key) => onPick(key === teamKey ? "workspace" : key) }}
      actions={can && <>
        <Button type="button" variant="outline" size="sm" disabled={full || busy} onClick={onNew} className="max-lg:min-h-11"><Plus aria-hidden />New look</Button>
        <Button type="button" variant="outline" size="sm" disabled={full || busy} onClick={onLoad} className="max-lg:min-h-11"><Upload aria-hidden />Load a look file</Button>
      </>}
      groups={[{ heading: "This Workspace", empty: "None saved yet.", rows }, { heading: "Standard", rows: [ziffr] }]}
    >
      {children}
    </LookList>
  );
}
