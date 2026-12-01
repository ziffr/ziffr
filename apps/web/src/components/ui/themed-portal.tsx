"use client"
// A popup follows the Theme (GLOSSARY: Theme) of the area it was opened from. It is drawn at the end of the page,
// outside that area, so its portal takes the area's custom properties with it (spec 0079).
import { createContext, useContext } from "react"

/** What a popup's portal takes with it from the themed area around the control that opens it; nothing outside one. */
export type ThemedArea = { className?: string; style?: React.CSSProperties }

/** The themed area a component is drawn in, set by ThemeScope. */
export const ThemedAreaContext = createContext<ThemedArea>({})

/** Props for a popup's portal: `<Popover.Portal {...useThemedPortal()}>`. */
export const useThemedPortal = () => useContext(ThemedAreaContext)
