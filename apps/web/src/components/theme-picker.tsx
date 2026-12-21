"use client";
// Picks the theme of one dashboard or deck (GLOSSARY: Theme). Empty means the team default.
import Link from "next/link";
import { useId, useTransition } from "react";
import { Palette } from "lucide-react";
import { toast } from "sonner";
import { addStandardTheme, themeLogoSource } from "@/app/theme-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";
import { addedStandardTheme, STANDARD_THEMES, standardTheme } from "@ziffr/core/standard-themes";
import type { Theme } from "@ziffr/core/types";

/** The value of a standard Theme's option: this and its key. A Workspace's own Theme has its id. */
const STANDARD = "standard:";

/** `onChange` saves the pick; a refusal it answers is shown in a toast. A Theme that shows a Pack's logo asks whose it is
 * first, as "Make team default" does (spec 0039), through the same core call. */
export function ThemePicker({ themes, value, onChange, disabled, canAdd = false, stacked = false, linkLabel = "App Content" }: { themes: Theme[]; value: number | null; onChange: (id: number | null) => Promise<unknown>; disabled?: boolean; canAdd?: boolean; /** The select fills its row, under a label the page draws, with the link below it. */ stacked?: boolean; /** The words of the link to where App Content is edited. */ linkLabel?: string }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const id = useId();
  const def = themes.find((t) => t.is_default);
  // The standard Themes the Workspace does not have yet, for whoever may add Themes (`canAdd`; the core checks again).
  const standard = canAdd ? STANDARD_THEMES.filter((s) => !addedStandardTheme(s, themes)) : [];
  // Picking a standard Theme adds it first, then it is picked like any other.
  const pick = async (picked: string) => {
    const std = picked.startsWith(STANDARD) ? standardTheme(picked.slice(STANDARD.length)) : undefined;
    const v = std ? unwrap(await addStandardTheme(std.key, true)) : picked ? Number(picked) : null;
    if (std) toast.success(`${std.name} added to this Workspace`);
    const from = v === null ? null : unwrap(await themeLogoSource(v));
    const kit = from?.pack ?? "";
    if (from && !(await confirm({ title: `Use ${themes.find((t) => t.id === v)?.name ?? std?.name ?? "this App Content"}?`, description: `This App Content shows ${from.author || "the author"}\u2019s logo, from the Starter Kit ${kit}. It will show wherever this is drawn, in presentations and View Links too.`, confirmLabel: "Use this App Content", destructive: false }))) return;
    unwrap(await onChange(v));
  };
  return (
    <span className={stacked ? "grid min-w-0 gap-2 text-sm" : "flex min-w-0 flex-wrap items-center gap-2 text-sm"}>
      <span className={stacked ? "flex min-w-0 items-center" : "flex min-w-0 items-center gap-1.5"}>
        <Label htmlFor={id}>
          {!stacked && <Palette aria-hidden className="size-4 text-muted-foreground" />}
          <span className="sr-only">App Content</span>
        </Label>
        <NativeSelect
          id={id}
          value={value ?? ""}
          disabled={disabled || pending}
          onChange={(e) => { const picked = e.target.value; start(async () => { try { await pick(picked); } catch (err) { toast.error("App Content not changed", { description: shown(err) }); } }); }}
          className={stacked ? "w-full" : "min-w-0"}
        >
          <NativeSelectOption value="">{def ? `${def.name} (team default)` : "Team default"}</NativeSelectOption>
          {themes.filter((t) => !t.is_default).map((t) => <NativeSelectOption key={t.id} value={t.id}>{t.name}</NativeSelectOption>)}
          {standard.length > 0 && (
            <NativeSelectOptGroup label="Standard App Content">
              {standard.map((s) => <NativeSelectOption key={s.key} value={`${STANDARD}${s.key}`}>{s.name}</NativeSelectOption>)}
            </NativeSelectOptGroup>
          )}
        </NativeSelect>
      </span>
      {dialog}
      <Link href="/settings/appearance#app-content" className="inline-flex items-center text-sm underline max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11">{linkLabel}</Link>
    </span>
  );
}
