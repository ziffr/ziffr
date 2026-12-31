// First Steps, the chapter "Your first Dashboard" (spec 0151; GLOSSARY: First Steps, Dashboard): drawn by the page.
import type { ScreenProps } from "./types";

/** The chapter as the server drew it. */
export function DashboardScreen({ context }: ScreenProps) {
  return <>{context.dashboard}</>;
}
