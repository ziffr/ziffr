// A picture of one of Ziffr's own screens in an App Look (GLOSSARY: App Look), for the editor: the menu with the logo, a
// page with figures, a chart, a field and buttons, drawn with the look's variables only. Each part says which variables
// draw it (`data-uses`), so a click on it can jump to the control and a changed one can be marked.
import { draftVars } from "@/lib/app-look-draft";
import type { AppLook } from "@ziffr/core/app-look";

const MENU = ["Home", "Metrics", "Dashboards", "Decks", "Workflows"];
const BARS = [62, 44, 80, 36, 58];
const uses = (...names: string[]) => ({ "data-uses": names.join(" ") });

/** The picture, light or dark. `look` must have passed `validateAppLook`; `mark` is the variable to outline. */
export function AppScreenPreview({ look, mode, mark, logo, name }: { look: AppLook; mode: "light" | "dark"; mark: string | null; logo: string | null; name: string }) {
  const { vars, fonts } = draftVars(look);
  return (
    <div data-preview="" aria-hidden className="p-3 lg:p-5" style={{ "--mark": "var(--ring)" } as React.CSSProperties}>
      {mark && /^[-a-z0-9]+$/.test(mark) && <style>{`[data-preview] [data-uses~="${mark}"]{outline:2px solid var(--mark);outline-offset:1px}`}</style>}
      {fonts.map((href) => <link key={href} href={href} rel="stylesheet" precedence="theme-font" data-theme-font={href} />)}
      <div style={{ ...(vars as React.CSSProperties), colorScheme: mode }} className="mx-auto flex min-h-64 max-w-2xl cursor-pointer overflow-hidden rounded-[var(--radius-card)] border border-border bg-background font-sans text-foreground shadow-md lg:min-h-96" {...uses("--color-background", "--font-sans")}>
        <div className="flex w-24 shrink-0 flex-col gap-1 border-r border-sidebar-border bg-sidebar p-2 text-xs text-sidebar-foreground sm:w-40 sm:p-3" {...uses("--color-sidebar", "--color-sidebar-foreground", "--color-sidebar-border")}>
          <div className="mb-2 flex h-7 items-center" {...uses("logo")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the Workspace's own small logo */}
            {logo ? <img src={logo} alt="" className="max-h-7 max-w-full object-contain" /> : <span className="truncate font-heading text-sm font-semibold">{name}</span>}
          </div>
          {MENU.map((m, i) => i === 1
            ? <span key={m} className="rounded-[var(--radius-control)] bg-sidebar-primary px-2 py-1 font-medium text-sidebar-primary-foreground" {...uses("--color-sidebar-primary", "--color-sidebar-primary-foreground")}>{m}</span>
            : i === 2
              ? <span key={m} className="rounded-[var(--radius-control)] bg-sidebar-accent px-2 py-1 text-sidebar-accent-foreground" {...uses("--color-sidebar-accent", "--color-sidebar-accent-foreground")}>{m}</span>
              : <span key={m} className="truncate px-2 py-1">{m}</span>)}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 font-heading text-base font-semibold" {...uses("--color-foreground", "--font-heading")}>Metrics</p>
            <span className="rounded-[var(--radius-control)] bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground" {...uses("--color-secondary", "--color-secondary-foreground", "--radius-control", "--radius")}>Share</span>
            <span className="rounded-[var(--radius-control)] bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground" {...uses("--color-primary", "--color-primary-foreground", "--radius-control", "--radius")}>Add value</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[var(--radius-card)] border border-border bg-card p-3 text-card-foreground shadow-[var(--shadow-card)]" {...uses("--color-card", "--color-card-foreground", "--color-border", "--radius-card", "--shadow-card")}>
              <p className="text-xs text-muted-foreground" {...uses("--color-muted-foreground")}>Monthly revenue</p>
              <p className="font-heading text-xl font-semibold">€ 128,400</p>
              <p className="mt-1 flex flex-wrap gap-1.5 text-xs font-medium">
                <span className="rounded-full bg-good-ground px-1.5 text-good" {...uses("--color-good", "--color-good-ground")}>+12 %</span>
                <span className="rounded-full bg-bad-ground px-1.5 text-bad" {...uses("--color-bad", "--color-bad-ground", "--color-destructive")}>-3 %</span>
                <span className="rounded-full bg-warn-ground px-1.5 text-warn" {...uses("--color-warn", "--color-warn-ground")}>Due</span>
              </p>
            </div>
            <div className="rounded-[var(--radius-card)] border border-border bg-card p-3 shadow-[var(--shadow-card)]" {...uses("--color-card", "--color-border", "--radius-card", "--shadow-card")}>
              <div className="flex h-16 items-end gap-2" {...uses("--color-chart-1", "--color-chart-2", "--color-chart-3", "--color-chart-4", "--color-chart-5")}>
                {BARS.map((h, i) => <span key={i} className="flex-1 rounded-t-sm" style={{ height: `${h}%`, background: `var(--color-chart-${i + 1})` }} />)}
              </div>
              <p className="mt-1.5 rounded-sm bg-target-band px-1.5 text-xs" {...uses("--color-target-band")}>Target</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="min-w-32 flex-1 rounded-[var(--radius-control)] border border-input bg-card px-2 py-1.5 text-muted-foreground" {...uses("--color-input", "--radius-control", "--radius")}>Search</span>
            <span className="rounded-[var(--radius-control)] bg-muted px-2 py-1.5 text-muted-foreground" {...uses("--color-muted", "--color-muted-foreground")}>Archived</span>
            <span className="rounded-[var(--radius-control)] bg-accent px-2 py-1.5 text-accent-foreground ring-2 ring-ring" {...uses("--color-accent", "--color-accent-foreground", "--color-ring")}>Selected</span>
          </div>
          <div className="w-fit rounded-[var(--radius-card)] border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-[var(--shadow-card)]" {...uses("--color-popover", "--color-popover-foreground")}>Menu <span className="ml-3 rounded-[var(--radius-control)] bg-destructive px-2 py-0.5 text-destructive-foreground" {...uses("--color-destructive", "--color-destructive-foreground")}>Delete</span></div>
        </div>
      </div>
    </div>
  );
}
