"use client";
// Picks the fonts of one dashboard or deck, or the team default (GLOSSARY: Font Set). The first entry is no pick: the team
// default Font Set where one is passed, else the Theme's fonts.
import { useId, useTransition } from "react";
import { Type } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";
import { FONT_SETS, fontSet, themeFontNames } from "@ziffr/core/font-sets";
import type { ThemeTokens } from "@ziffr/core/types";

/** `tokens` are those of the Theme in use, without any Font Set; `onChange` saves the pick, and a refusal it answers is
 * shown in a toast. `help` is a line under the field. */
export function FontsPicker({ value, tokens, teamDefault, help, stacked = false, onChange }: { value: string | null; tokens: ThemeTokens | undefined; teamDefault?: string; help?: string; /** The label stands above a select that fills its row. */ stacked?: boolean; onChange: (key: string | null) => Promise<unknown> }) {
  const [pending, start] = useTransition();
  const team = fontSet(teamDefault);
  const none = team ? `Team default (${team.name})` : tokens ? `From the Theme (${themeFontNames(tokens)})` : "From the Theme";
  const helpId = useId();
  const field = (
    <label className={stacked ? "grid min-w-0 gap-1 text-sm" : "flex min-w-0 items-center gap-1.5 text-sm"}>
      {/* One span, so the icon stays beside its word where a page stacks a label above its field. */}
      <span className={stacked ? "sr-only" : "flex shrink-0 items-center gap-1.5"}>
        {!stacked && <Type aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
        Fonts
      </span>
      <NativeSelect
        className={stacked ? "w-full" : "min-w-0 max-md:w-full max-md:flex-1"}
        // A stored key Ziffr does not know counts as no pick.
        value={fontSet(value)?.key ?? ""}
        aria-describedby={help ? helpId : undefined}
        disabled={pending}
        onChange={(e) => { const picked = e.target.value || null; start(async () => { try { unwrap(await onChange(picked)); } catch (err) { toast.error("Fonts not changed", { description: shown(err) }); } }); }}
      >
        <NativeSelectOption value="">{none}</NativeSelectOption>
        {FONT_SETS.map((s) => <NativeSelectOption key={s.key} value={s.key}>{s.name}</NativeSelectOption>)}
      </NativeSelect>
    </label>
  );
  if (!help) return field;
  return (
    <div className="min-w-0 space-y-1">
      {field}
      <p id={helpId} className="text-xs text-muted-foreground">{help}</p>
    </div>
  );
}
