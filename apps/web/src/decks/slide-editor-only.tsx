"use client";
// What only makes sense where the slide editor can show (GLOSSARY: Deck; spec 0069), such as starting an empty deck to
// draw. A server page wraps it, because only the browser knows the address a license key is needed for.
import type { ReactNode } from "react";
import { useSlideEditorShows } from "./use-slide-editor";

/** Its children, once it is known that the slide editor can show here; nothing otherwise. */
export function SlideEditorOnly({ children }: { children: ReactNode }) {
  return useSlideEditorShows() ? <>{children}</> : null;
}
