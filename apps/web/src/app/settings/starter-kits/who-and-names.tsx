"use client";
// The two steps of Export as Pack that keep people out of the file (spec 0058, GLOSSARY: Pack, Position): "Who does what",
// where each set of places a person or Group holds gets a Position name, and the name check, where every name, address,
// handle or Group name still found in a text is changed for this export or confirmed to be about no person. The names
// shown here stay on this screen; the core leaves them out of the file and refuses a file that still holds one.
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import type { WhoDoesWhat } from "@ziffr/core/pack-export-who";
import type { NameHit } from "@ziffr/core/pack-export-names";

/** "Who does what": a Position name for each line, or none. `names` is the typed name by line. */
export function WhoStep({ who, names, onChange }: { who: WhoDoesWhat; names: Record<string, string>; onChange: (names: Record<string, string>) => void }) {
  return (
    <div className="space-y-3">
      {who.offered.length > 0 && <datalist id="position-names">{who.offered.map((n) => <option key={n} value={n} />)}</datalist>}
      <ul className="space-y-3">
        {who.lines.map((l) => (
          <li key={l.id} className="rounded-[var(--radius-control)] border p-2.5">
            <p className="font-medium [overflow-wrap:anywhere]">{l.holders.join(", ")}</p>
            <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{l.places.join("; ")}</p>
            <label className="mt-2 block text-xs font-medium">Position name
              <Input list="position-names" maxLength={60} value={names[l.id] ?? ""} onChange={(e) => onChange({ ...names, [l.id]: e.target.value })} placeholder="e.g. Finance lead; empty leaves it open" className="mt-1 max-sm:min-h-11 max-sm:text-base" />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The name check: each text that still holds a word about a person, to change, and the words to confirm. */
export function NamesStep({ hits, texts, notPeople, onText, onNotPeople }: { hits: NameHit[]; texts: Record<string, string>; notPeople: string[]; onText: (path: string, text: string) => void; onNotPeople: (words: string[]) => void }) {
  const words = [...new Set([...notPeople, ...hits.flatMap((h) => h.words)])].sort();
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1 text-xs font-medium">Words found. Tick a word only if it is not about a person or a team here.</legend>
        {words.map((w) => (
          <label key={w} className="flex min-h-11 items-center gap-2 [overflow-wrap:anywhere]">
            <NativeCheckbox checked={notPeople.includes(w)} onChange={(e) => onNotPeople(e.target.checked ? [...notPeople, w] : notPeople.filter((x) => x !== w))} />
            <span>“{w}” is not about a person</span>
          </label>
        ))}
      </fieldset>
      {hits.map((h) => (
        <label key={h.path} className="block text-xs font-medium [overflow-wrap:anywhere]">{h.where}: {h.restricted ? "it holds a detail only an Owner or Admin may see. Write it anew." : h.words.map((w) => `“${w}”`).join(", ")}
          <Textarea value={texts[h.path] ?? h.text} onChange={(e) => onText(h.path, e.target.value)} className="mt-1 max-sm:text-base" />
        </label>
      ))}
    </div>
  );
}
