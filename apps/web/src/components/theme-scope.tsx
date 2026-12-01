"use client";
// Paints its children in a theme (GLOSSARY: Theme) and loads the theme's fonts once.
import { useContext, useEffect, useMemo } from "react";
import { fontHrefs, isDark, themeVars } from "@ziffr/core/themes";
import { darkOf, followsAppearance } from "@ziffr/core/theme-dark";
import type { Theme } from "@ziffr/core/types";
import { ThemedAreaContext, type ThemedArea } from "@/components/ui/themed-portal";
import { cn } from "@/lib/utils";

/** Adds the theme's font stylesheets to the page, each once. */
function useThemeFonts(theme: Theme | undefined) {
  useEffect(() => {
    if (!theme) return;
    for (const href of fontHrefs(theme.tokens)) {
      if (document.head.querySelector(`link[data-theme-font="${CSS.escape(href)}"]`)) continue;
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = href;
      l.dataset.themeFont = href;
      document.head.appendChild(l);
    }
  }, [theme]);
}

/** How a Theme is drawn (#583): "follow" goes dark with the viewer's Appearance if the Theme says so (the default);
 * "designed" is always as designed: for what must look as it was made or shared (Snapshots, View Links); "dark" forces
 * the dark variant (the Theme editor's preview). */
export type ThemeScheme = "follow" | "designed" | "dark";

/** The custom properties and direct styles of `style` that a popup takes along: never what only paints the area itself,
 * such as a background. */
const carried = (style: React.CSSProperties) => Object.fromEntries(Object.entries(style).filter(([k]) => k.startsWith("--") || k === "color" || k === "fontFamily" || k === "colorScheme")) as React.CSSProperties;

/** Paints its children in the theme's colours and fonts, and hands them to popups opened from inside. */
export function ThemeScope({ theme, scheme = "follow", className, children, ref, ...rest }: { theme: Theme | undefined; scheme?: ThemeScheme; className?: string; children: React.ReactNode; ref?: React.Ref<HTMLDivElement> } & React.HTMLAttributes<HTMLDivElement>) {
  useThemeFonts(theme);
  const dark = theme && scheme !== "designed" && (scheme === "dark" || followsAppearance(theme.tokens)) ? darkOf(theme.tokens) : null;
  const around = useContext(ThemedAreaContext);
  // Where the Theme does not go dark with the viewer, the scope says which scheme its own colours are, so form controls
  // and scrollbars inside it match them; where it follows, the scope inherits the page's scheme (appearance.css).
  const style: React.CSSProperties = { ...(theme ? themeVars(theme.tokens, dark?.colours) : {}), ...(theme ? { colorScheme: dark ? (scheme === "dark" ? "dark" : undefined) : isDark(theme.tokens) ? "dark" : "light" } : {}), ...rest.style };
  // Only the values matter, so popups are not drawn again for a new object that says the same.
  const key = theme ? JSON.stringify(carried(style)) : "";
  const area = useMemo<ThemedArea | null>(() => (key ? { className: "themed", style: JSON.parse(key) as React.CSSProperties } : null), [key]);
  return (
    <ThemedAreaContext.Provider value={area ?? around}>
      <div {...rest} ref={ref} data-theme-id={theme?.id} className={cn("themed", className)} style={style}>
        {children}
      </div>
    </ThemedAreaContext.Provider>
  );
}
