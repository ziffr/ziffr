// A small picture of Ziffr's own screens in an App Look (GLOSSARY: App Look): a side bar, a card with a figure, a button and
// a good and a bad value, drawn with the look's variables only. Used on the Appearance page and in the Theme editor.
import { DEFAULT_APP_LOOK, appLookVars, type AppLook } from "@ziffr/core/app-look";
import { cn } from "@/lib/utils";

// Ziffr's own look written out in full, so its card does not inherit the look the person wears.
const ZIFFR: AppLook = { light: { ...DEFAULT_APP_LOOK.light, "--font-sans": "inter", "--font-heading": "inter" }, dark: DEFAULT_APP_LOOK.dark };

/** The look as it would be drawn, light or dark. `look` must have passed `validateAppLook` (only checked forms are written out; null is Ziffr's own). */
export function AppLookPreview({ look, mode, className }: { look: AppLook | null; mode: "light" | "dark"; className?: string }) {
  const base = appLookVars(ZIFFR);
  const own = look ? appLookVars(look) : null;
  // What a look leaves out is Ziffr's, not whatever the page around it wears.
  const vars = { ...base.vars, ...own?.vars };
  const fonts = [...new Set([...base.fonts, ...(own?.fonts ?? [])])];
  return (
    <div
      aria-hidden
      data-slot="app-look-preview"
      style={{ ...(vars as React.CSSProperties), colorScheme: mode }}
      className={cn("flex min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-border bg-background font-sans text-foreground", className)}
    >
      {fonts.map((href) => <link key={href} href={href} rel="stylesheet" precedence="theme-font" data-theme-font={href} />)}
      <div className="flex w-16 shrink-0 flex-col gap-1.5 bg-sidebar p-2 text-sidebar-foreground">
        <span className="h-2 w-8 rounded-sm bg-sidebar-primary" />
        <span className="h-4 rounded-sm bg-sidebar-accent" />
        <span className="h-2 w-10 rounded-sm bg-sidebar-border" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="rounded-[var(--radius-card)] border border-border bg-card p-3 text-card-foreground shadow-[var(--shadow-card)]">
          <p className="font-heading text-sm font-semibold">Revenue</p>
          <p className="text-xs text-muted-foreground">Last month</p>
          <p className="mt-1 flex gap-3 text-sm font-medium"><span className="text-good">+12 %</span><span className="text-bad">-3 %</span></p>
        </div>
        <span className="w-fit rounded-[var(--radius-control)] bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">Save</span>
      </div>
    </div>
  );
}
