"use client";
// GLOSSARY: Analyze, Installation Settings (ticket #3180). Which Analyze screen is drawn: the new layout where the Installation Setting
// ZIFFR_ANALYZE_LAYOUT chose it, else the screen of v0.37.0, kept in ./legacy. The page decides on the server and passes the choice down;
// the two are never mixed. The choice is only a boolean: nothing else about the Installation Settings reaches the browser.
import type { ComponentProps } from "react";
import { AnalyzeScreen } from "./screen";
import { AnalyzeScreen as UsualAnalyzeScreen } from "./legacy/screen";

/** The Analyze screen of the layout this Installation chose: `newLayout` true for the new one, false (the default) for the usual one. */
export function AnalyzeLayout({ newLayout, ...props }: { newLayout: boolean } & ComponentProps<typeof AnalyzeScreen>) {
  return newLayout ? <AnalyzeScreen {...props} /> : <UsualAnalyzeScreen {...props} />;
}
