"use client";
// Your Appearance (GLOSSARY: Appearance) from anywhere: the account menu, the phone's More sheet and the search's
// commands. The page's own `data-appearance` is what is shown, so every place agrees; the server action checks and saves.
import { useState, useSyncExternalStore } from "react";
import { Check, ChevronRight, SunMoon } from "lucide-react";
import { toast } from "sonner";
import { setAppearance } from "@/app/settings-actions";
import { APPEARANCES, APPEARANCE_WORDS, parseAppearance, type Appearance } from "@ziffr/core/appearance";
import { shown, unwrap } from "@/lib/action-error";
import { DropdownMenuGroup, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { MenuRow } from "@/components/ui/tab-bar";
import { cn } from "@/lib/utils";

/** Changes the page at once, then saves; a refused save puts the old one back. */
export async function pickAppearance(next: Appearance) {
  const root = document.documentElement;
  const before = root.dataset.appearance;
  root.dataset.appearance = next;
  try {
    unwrap(await setAppearance(next));
  } catch (err) {
    if (before === undefined) delete root.dataset.appearance;
    else root.dataset.appearance = before;
    toast.error("Not saved", { description: shown(err) });
  }
}

const watch = (changed: () => void) => {
  const seen = new MutationObserver(changed);
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });
  return () => seen.disconnect();
};

/** The Appearance the page is drawn in now; `server` stands until the browser has read the page. */
export function useAppearance(server: Appearance = "system"): Appearance {
  return useSyncExternalStore(watch, () => parseAppearance(document.documentElement.dataset.appearance ?? server), () => server);
}

/** The four choices inside an account menu. */
export function AppearanceMenuGroup() {
  const current = useAppearance();
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>Appearance</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={current} onValueChange={(v) => void pickAppearance(v as Appearance)}>
        {APPEARANCES.map((a) => <DropdownMenuRadioItem key={a} value={a} closeOnClick>{APPEARANCE_WORDS[a].label}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

/** The phone More sheet's Appearance row, which opens the four choices. */
export function PhoneAppearance() {
  const current = useAppearance();
  const [open, setOpen] = useState(false);
  return (
    <li>
      <MenuRow icon={<SunMoon aria-hidden />} aria-expanded={open} aria-controls="more-appearance" onClick={() => setOpen(!open)}>
        Appearance<span className="ml-2 truncate text-xs text-muted-foreground">{APPEARANCE_WORDS[current].label}</span><ChevronRight aria-hidden className={cn("ml-auto transition-transform motion-reduce:transition-none", open && "rotate-90")} />
      </MenuRow>
      {open && (
        <ul id="more-appearance" className="ml-5 border-l border-border pl-2">
          {APPEARANCES.map((a) => (
            <li key={a}><MenuRow aria-pressed={current === a} icon={<Check aria-hidden className={cn(current !== a && "invisible")} />} onClick={() => void pickAppearance(a)}>{APPEARANCE_WORDS[a].label}</MenuRow></li>
          ))}
        </ul>
      )}
    </li>
  );
}
